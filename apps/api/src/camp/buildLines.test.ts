import {
  openingById,
  pgnMoves,
  positionAfter,
  positionKey,
  unreachableMoves,
  type ExplorerPosition,
  type OpeningGame,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { buildLines, NoOpponentReplies, openingRecord, type BuildSources } from './buildLines.js';

const fenAfter = (san: string) => {
  const chess = new Chess();
  for (const move of san.split(' ')) chess.move(move);
  return chess.fen();
};
const at = (san: string) => positionKey(fenAfter(san));
const ITALIAN = 'e4 e5 Nf3 Nc6 Bc4 Bc5';

const stats = (position: string, moves: Record<string, number>): ExplorerPosition => ({
  white: Object.values(moves).reduce((sum, n) => sum + n, 0),
  draws: 0,
  black: 0,
  opening: null,
  moves: Object.entries(moves).map(([san, games]) => {
    const move = new Chess(`${position} 0 1`).move(san);
    const uci = move.from + move.to;
    return { uci, san, white: games, draws: 0, black: 0, averageRating: null, opening: null };
  }),
});
const explorer = (positions: Record<string, Record<string, number>>) => async (fen: string) =>
  stats(positionKey(fen), positions[positionKey(fen)] ?? {});

/** Plays the first legal move and scores a position by `bad`: centipawns the mover gave away. */
const engine = (best: Record<string, string> = {}, bad: Record<string, number> = {}) => ({
  lines: async (fen: string) => {
    const chess = new Chess(fen);
    const san = best[positionKey(fen)] ?? chess.moves()[0]!;
    const move = chess.move(san);
    return [{ moves: [move.from + move.to], score: { cp: bad[positionKey(fen)] ?? 0 } }];
  },
});
const sources = (more: Partial<BuildSources> = {}): BuildSources => ({
  engine: engine(),
  players: null,
  masters: null,
  human: null,
  ...more,
});
const request = (more: Partial<Parameters<typeof buildLines>[0]> = {}) => ({
  color: 'black' as const,
  trunk: openingById('italian')!.moves,
  ownMoves: 2,
  repertoire: [],
  games: [],
  ...more,
});
const ownAt = (lines: Awaited<ReturnType<typeof buildLines>>, position: string) =>
  lines.find((move) => move.own && move.position === position)?.san;
const game = (san: string, score = 1): OpeningGame => {
  const chess = new Chess();
  const plies = san.split(' ').map((s, i) => {
    const position = positionKey(chess.fen());
    const move = chess.move(s);
    return { ply: i + 1, position, uci: move.from + move.to, san: s, drop: null, best: null };
  });
  return { score, playedAt: new Date(0), plies };
};

describe('buildLines', () => {
  const players = explorer({ [at(ITALIAN)]: { c3: 600, 'O-O': 300, d3: 90, a3: 10 } });

  it('answers the replies met most, as many as the level asks for', async () => {
    const lines = await buildLines(request(), sources({ players }));
    const root = lines.filter((move) => move.position === at(ITALIAN)).map((move) => move.san);
    expect(root).toEqual(['c3', 'O-O']);
    expect(lines.filter((move) => move.own)).toHaveLength(3 + 2);
    expect(unreachableMoves(lines)).toEqual([]);
  });

  it('puts what the player meets in their own games first', async () => {
    const games = Array.from({ length: 30 }, () => game(`${ITALIAN} Ng5`));
    const lines = await buildLines(request({ ownMoves: 1, games }), sources({ players }));
    expect(ownAt(lines, at(`${ITALIAN} Ng5`))).toBeDefined();
    expect(ownAt(lines, at(`${ITALIAN} c3`))).toBeUndefined();
  });

  it('keeps the player’s move while it is sound, else plays the masters’', async () => {
    const position = at(`${ITALIAN} c3`);
    const repertoire = pgnMoves('black', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Qf6 *');
    const masters = explorer({ [position]: { Nf6: 900, d6: 100 } });
    const build = (bad: Record<string, number>) =>
      buildLines(
        request({ repertoire, ownMoves: 1 }),
        sources({ players, masters, engine: engine({ [position]: 'Nf6' }, bad) }),
      );
    expect(ownAt(await build({}), position)).toBe('Qf6');
    const afterQueen = positionAfter(position, 'd8f6');
    expect(ownAt(await build({ [afterQueen]: 150 }), position)).toBe('Nf6');
  });

  it('passes over a popular move the engine refutes', async () => {
    const position = at(`${ITALIAN} c3`);
    const masters = explorer({ [position]: { Nf6: 900, d6: 300 } });
    const bad = { [positionAfter(position, 'g8f6')]: 200 };
    const lines = await buildLines(
      request({ ownMoves: 1 }),
      sources({ players, masters, engine: engine({}, bad) }),
    );
    expect(ownAt(lines, position)).toBe('d6');
  });

  it('starts with the player’s own move when it is their turn after the opening', async () => {
    const lines = await buildLines(
      request({ color: 'white', ownMoves: 2 }),
      sources({
        engine: engine({ [at(ITALIAN)]: 'c3' }),
        players: explorer({ [at(`${ITALIAN} c3`)]: { Nf6: 100 } }),
      }),
    );
    expect(ownAt(lines, at(ITALIAN))).toBe('c3');
  });

  it('does without the explorer, from the human model or the player’s games', async () => {
    const down = async () => Promise.reject(new Error('offline'));
    const human = async (line: readonly string[]): Promise<Record<string, number>> =>
      line.length === 6 ? { b2b4: 0.9 } : {};
    const guessed = await buildLines(request({ ownMoves: 1 }), sources({ players: down, human }));
    expect(ownAt(guessed, at(`${ITALIAN} b4`))).toBeDefined();
    const games = [game(`${ITALIAN} d4`)];
    const met = await buildLines(request({ ownMoves: 1, games }), sources());
    expect(ownAt(met, at(`${ITALIAN} d4`))).toBeDefined();
    await expect(buildLines(request(), sources())).rejects.toThrow(NoOpponentReplies);
  });

  it('fails rather than leave out the lines a broken explorer hides', async () => {
    const games = [game(`${ITALIAN} d4`)];
    const down = async () => Promise.reject(new Error('offline'));
    await expect(buildLines(request({ games }), sources({ players: down }))).rejects.toThrow(
      'offline',
    );
  });
});

describe('openingRecord', () => {
  it('counts the games that reached the opening and how they went', () => {
    const games = [
      game(`${ITALIAN} c3`, 1),
      game(ITALIAN, 0),
      game(`${ITALIAN} d3`, 0),
      game('e4 c5'),
    ];
    expect(openingRecord(games, openingById('italian')!.moves)).toEqual({
      games: 2,
      score: 0.5,
    });
  });
});
