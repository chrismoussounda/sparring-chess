import type { EngineLine, HumanPosition } from '@sparring/coach';
import type { AnalysisStore } from '@sparring/db';
import { EngineTimeoutError } from '@sparring/engine';
import { Chess } from 'chess.js';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import {
  analyseGame,
  analyseNextGame,
  cachedLines,
  maiaRatings,
  toRows,
  type LinesProvider,
} from './analyse.js';

const SCHOLAR = '[Result "1-0"]\n\n1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';

const mateInOne: LinesProvider = {
  async lines(fen) {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    const mate = moves.find((m) => {
      const next = new Chess(fen);
      next.move(m.lan);
      return next.isCheckmate();
    });
    if (mate) return [{ moves: [mate.lan], score: { mate: 1 } }];
    return moves.length ? [{ moves: [moves[0]!.lan], score: { cp: 0 } }] : [];
  },
};

describe('analyseGame', () => {
  it('grades every move and finds the blunder that allows mate', async () => {
    const analysis = await analyseGame(SCHOLAR, mateInOne);
    expect(analysis.plies.map((p) => p.report.classification.class)).toEqual([
      'best',
      'best',
      'best',
      'best',
      'best',
      'blunder',
      'best',
    ]);
    expect(analysis.plies[5]).toMatchObject({ ply: 6, uci: 'g8f6' });
    expect(analysis.accuracy.white).toBeGreaterThan(analysis.accuracy.black!);

    const rows = toRows('g1', analysis, 18);
    expect(rows[6]).toMatchObject({ ply: 7, moveUci: 'h5f7', mate: 1, evalCp: null, depth: 18 });
    expect(rows[5]).toMatchObject({ evalCp: 0, bestMove: rows[5]?.pv?.[0] });
    expect(rows[5]?.explanation).toMatchObject({ kind: 'mateAllowed', line: ['Qxf7#'], pawns: 1 });
    expect(rows[4]?.explanation).toBeNull();
  });

  it('says why the threat cannot simply be taken back', async () => {
    const start = 'r1bqk2r/6pp/n1pb1pn1/pp2p3/4P3/P1N1BNP1/1PP2PBP/R2QR1K1 b kq - 1 12';
    const pgn = `[FEN "${start}"]
[SetUp "1"]

12... O-O *`;
    const byPosition: Record<string, EngineLine[]> = {
      [start.split(' ')[0]!]: [{ moves: ['c8e6', 'd1e2'], score: { cp: -14 } }],
      'r1bq1rk1/6pp/n1pb1pn1/pp2p3/4P3/P1N1BNP1/1PP2PBP/R2QR1K1': [
        { moves: ['c3b5', 'd6c5', 'd1d8', 'f8d8', 'b5c7'], score: { cp: 163 } },
      ],
      'r1bq1rk1/6pp/n2b1pn1/pp2p3/4P3/P3BNP1/1PP2PBP/R2QR1K1': [
        { moves: ['d1d5', 'g8h8', 'd5a8'], score: { cp: 362 } },
      ],
    };
    const provider: LinesProvider = {
      lines: async (fen) => byPosition[fen.split(' ')[0]!] ?? [],
    };
    const [row] = toRows('g1', await analyseGame(pgn, provider), 18);
    expect(row?.explanation).toMatchObject({
      takeBack: ['cxb5', 'Qd5+', 'Kh8', 'Qxa8'],
    });
  });

  it('keeps the explanation when the take-back position cannot be analysed', async () => {
    const start = 'r1bqk2r/6pp/n1pb1pn1/pp2p3/4P3/P1N1BNP1/1PP2PBP/R2QR1K1 b kq - 1 12';
    const pgn = `[FEN "${start}"]
[SetUp "1"]

12... O-O *`;
    const byPosition: Record<string, EngineLine[]> = {
      [start.split(' ')[0]!]: [{ moves: ['c8e6', 'd1e2'], score: { cp: -14 } }],
      'r1bq1rk1/6pp/n1pb1pn1/pp2p3/4P3/P1N1BNP1/1PP2PBP/R2QR1K1': [
        { moves: ['c3b5', 'd6c5', 'd1d8', 'f8d8', 'b5c7'], score: { cp: 163 } },
      ],
    };
    const provider: LinesProvider = {
      lines: async (fen) => {
        const lines = byPosition[fen.split(' ')[0]!];
        if (!lines) throw new EngineTimeoutError(60_000);
        return lines;
      },
    };
    const [row] = toRows('g1', await analyseGame(pgn, provider), 18);
    expect(row?.explanation).toBeTruthy();
    expect(row?.explanation).not.toHaveProperty('takeBack');
  });

  it('asks the human model once for the whole game, a little above each mover', async () => {
    const asked: HumanPosition[][] = [];
    const analysis = await analyseGame(SCHOLAR, mateInOne, {
      ratings: { white: 1200, black: 900 },
      model: async (positions) => {
        asked.push(positions);
        return positions.map((_, i): Record<string, number> =>
          i === 5 ? { g8f6: 0.6, d8e7: 0.1 } : { h5f7: 0.2 },
        );
      },
    });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toHaveLength(7);
    expect(asked[0]![0]).toMatchObject({ moves: [], eloSelf: 1300, eloOppo: 900 });
    expect(asked[0]![5]).toMatchObject({
      moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5'],
      eloSelf: 1000,
      eloOppo: 1200,
    });
    expect(analysis.plies[5]!.human).toEqual({
      g8f6: 0.6,
      [analysis.plies[5]!.linesBefore[0]!.moves[0]!]: 0,
    });
    expect(analysis.plies[6]!.report.suggestions[0]).toMatchObject({
      san: 'Qxf7#',
      kind: 'tactical',
    });
    expect(toRows('g1', analysis, 18)[5]!.human).toEqual(analysis.plies[5]!.human);
  });

  it('goes on without the human model when it fails', async () => {
    const analysis = await analyseGame(SCHOLAR, mateInOne, {
      ratings: { white: 1200, black: 900 },
      model: async () => {
        throw new Error('down');
      },
    });
    expect(analysis.plies).toHaveLength(7);
    expect(analysis.plies.every((p) => p.human === null)).toBe(true);
  });

  it('rejects text that is not a game', async () => {
    await expect(analyseGame('nonsense', mateInOne)).rejects.toThrow('Unreadable PGN');
  });
});

describe('maiaRatings', () => {
  it('converts chess.com ratings and keeps Lichess ones', () => {
    const game = { timeControl: '600', whiteRating: 1200, blackRating: null };
    const chesscom = maiaRatings({ ...game, source: 'chesscom' });
    expect(chesscom.white).toBeGreaterThan(1200);
    expect(chesscom.black).toBe(chesscom.white);
    expect(maiaRatings({ ...game, source: 'lichess' })).toEqual({ white: 1200, black: 1200 });
    expect(maiaRatings({ ...game, whiteRating: null, source: 'lichess' })).toEqual({
      white: 1500,
      black: 1500,
    });
  });
});

describe('cachedLines', () => {
  it('asks the engine once per position, whatever the move counters', async () => {
    const stored = new Map<string, unknown>();
    let calls = 0;
    const provider = cachedLines(
      {
        lines: async (): Promise<EngineLine[]> => (
          calls++,
          [{ moves: ['e2e4'], score: { cp: 20 } }]
        ),
      },
      { cached: async (k) => stored.get(k), cache: async (k, v) => void stored.set(k, v) },
      18,
    );
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
    await provider.lines(`${start} 0 1`);
    expect(await provider.lines(`${start} 4 3`)).toEqual([{ moves: ['e2e4'], score: { cp: 20 } }]);
    expect(calls).toBe(1);
    expect([...stored.keys()]).toEqual([`18|3|${start}`]);
  });
});

describe('analyseNextGame', () => {
  function store(games: { id: string; pgn: string }[]) {
    const status = new Map(games.map((g) => [g.id, 'pending']));
    const saved: string[] = [];
    const s: AnalysisStore = {
      claimNextGame: async () => {
        const next = games.find((g) => status.get(g.id) === 'pending');
        if (!next) return null;
        status.set(next.id, 'running');
        return {
          ...next,
          myColor: 'white',
          timeControl: null,
          source: 'pgn',
          whiteRating: null,
          blackRating: null,
        };
      },
      hasPendingGames: async () => [...status.values()].includes('pending'),
      analysedCount: async () => saved.length,
      saveAnalysis: async (id) => void (status.set(id, 'done'), saved.push(id)),
      failGame: async (id) => void status.set(id, 'failed'),
      resetRunning: async () => [],
      cached: async () => undefined,
      cache: async () => {},
    };
    return { s, status, saved };
  }

  it('analyses one game per run and says whether more are waiting', async () => {
    const { s, status } = store([
      { id: 'a', pgn: SCHOLAR },
      { id: 'b', pgn: 'broken' },
    ]);
    const analysed: string[] = [];
    const deps = {
      store: s,
      provider: mateInOne,
      depth: 10,
      log: pino({ level: 'silent' }),
      onAnalysed: async (game: { id: string }) => void analysed.push(game.id),
    };
    expect(await analyseNextGame(deps, 'p')).toEqual({ gameId: 'a', more: true });
    expect(await analyseNextGame(deps, 'p')).toEqual({ gameId: 'b', more: false });
    expect(Object.fromEntries(status)).toEqual({ a: 'done', b: 'failed' });
    expect(analysed).toEqual(['a']);
    expect(await analyseNextGame(deps, 'p')).toEqual({ gameId: null, more: false });
  });

  it('saves the mistakes before the game reads as done', async () => {
    const { s, status } = store([{ id: 'a', pgn: SCHOLAR }]);
    const seen: (string | undefined)[] = [];
    const deps = {
      store: s,
      provider: mateInOne,
      depth: 10,
      log: pino({ level: 'silent' }),
      onAnalysed: async (game: { id: string }) => void seen.push(status.get(game.id)),
    };
    await analyseNextGame(deps, 'p');
    expect(seen).not.toContain('done');
    expect(status.get('a')).toBe('done');
  });

  function timingOut(failures: number): LinesProvider {
    let left = failures;
    return {
      lines: (fen) =>
        left-- > 0 ? Promise.reject(new EngineTimeoutError(60_000)) : mateInOne.lines(fen),
    };
  }

  it('retries a game once after an engine timeout', async () => {
    const { s, status } = store([{ id: 'a', pgn: SCHOLAR }]);
    const deps = { store: s, provider: timingOut(1), depth: 10, log: pino({ level: 'silent' }) };
    expect(await analyseNextGame(deps, 'p')).toEqual({ gameId: 'a', more: false });
    expect(status.get('a')).toBe('done');
  });

  it('fails a game that times out twice', async () => {
    const { s, status } = store([{ id: 'a', pgn: SCHOLAR }]);
    const deps = { store: s, provider: timingOut(100), depth: 10, log: pino({ level: 'silent' }) };
    await analyseNextGame(deps, 'p');
    expect(status.get('a')).toBe('failed');
  });
});
