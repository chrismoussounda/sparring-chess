import type { ScoutGameRow, ScoutPositionRow, ScoutRow, ScoutStore } from '@sparring/db';
import type { Fetch } from '@sparring/import';
import { Chess } from 'chess.js';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import type { LinesProvider } from './analyse.js';
import { analyseScoutGame, fetchScout, SCOUT_BUSY_DELAY_MS, scoutTree } from './scout.js';

type Game = Omit<ScoutGameRow, 'scoutId'>;

function memoryStore(source: ScoutRow['source'], depth: ScoutRow['depth']) {
  const scout: ScoutRow = {
    id: 's1',
    source,
    username: 'bob',
    displayName: null,
    depth,
    status: 'queued',
    error: null,
    ratings: {},
    games: 0,
    style: null,
    report: null,
    requestedAt: new Date(),
    builtAt: null,
  };
  let games: Game[] = [];
  let positions: ScoutPositionRow[] = [];
  const store: ScoutStore = {
    request: async () => ({ scout, action: null }),
    scout: async () => ({ ...scout }),
    find: async () => scout,
    record: async () => ({ wins: 0, draws: 0, losses: 0 }),
    setStatus: async (_id, status, error = null) => void Object.assign(scout, { status, error }),
    saveFetched: async (_id, fetched) => {
      games = fetched.games;
      positions = fetched.positions;
      Object.assign(scout, {
        displayName: fetched.displayName,
        ratings: fetched.ratings,
        games: games.length,
      });
    },
    nextToAnalyse: async (_id, latest, depth) => {
      const recent = [...games]
        .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime())
        .slice(0, latest);
      const game = recent.find(
        (g) => !g.evals || (g.evalSource === 'engine' && (g.evalDepth ?? 0) < depth),
      );
      return game
        ? {
            externalId: game.externalId,
            pgn: game.pgn,
            color: game.color,
            timeControl: game.timeControl ?? null,
            rating: game.rating ?? null,
            opponentRating: game.opponentRating ?? null,
          }
        : null;
    },
    saveEvals: async (_id, externalId, e) => {
      const game = games.find((g) => g.externalId === externalId)!;
      Object.assign(game, {
        evals: e.evals,
        classes: e.classes,
        accuracy: e.accuracy,
        evalSource: 'engine',
        evalDepth: e.depth,
      });
    },
    markReady: async (_id, builtAt, built) =>
      void Object.assign(scout, { status: 'ready', builtAt, ...built }),
    unfinished: async () => [],
    games: async () =>
      games.map((g) => ({
        timeClass: null,
        timeControl: null,
        rating: null,
        opponentRating: null,
        openingEco: null,
        openingName: null,
        accuracy: null,
        evals: null,
        classes: null,
        evalSource: null,
        evalDepth: null,
        ...g,
        scoutId: 's1',
      })),
    moves: async () => [],
  };
  return { store, scout, games: () => games, positions: () => positions };
}

/** Plays the first legal move at +0.20 for the side to move. */
const engine: LinesProvider = {
  lines: async (fen) => {
    const move = new Chess(fen).moves({ verbose: true })[0];
    return move ? [{ moves: [move.lan], score: { cp: 20 } }] : [];
  },
};

const NOW = new Date('2026-12-03T12:00:00Z');
const log = pino({ level: 'silent' });

function deps(store: ScoutStore, fetchFn: Fetch, busy = false) {
  return {
    store,
    fetch: fetchFn,
    log,
    engines: { standard: engine, deep: engine, deepDepth: 18 },
    ownAnalysisBusy: async () => busy,
    now: () => NOW,
  };
}

const SCHOLAR = '1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0';
const pgn = (white: string, black: string, result: string, moves = SCHOLAR) =>
  `[White "${white}"]\n[Black "${black}"]\n[Result "${result}"]\n\n${moves}`;

function chesscomGame(n: number, endTime: string, bobWhite: boolean, accuracies = false) {
  const [white, black] = bobWhite ? ['Bob', 'eve'] : ['eve', 'Bob'];
  return {
    url: `https://www.chess.com/game/live/${n}`,
    pgn: pgn(white, black, '1-0'),
    time_class: 'blitz',
    time_control: '180',
    end_time: Date.parse(endTime) / 1000,
    rules: 'chess',
    white: { username: white, rating: bobWhite ? 1500 : 1400, result: 'win' },
    black: { username: black, rating: bobWhite ? 1400 : 1500, result: 'checkmated' },
    ...(accuracies && { accuracies: { white: 91.5, black: 40.2 } }),
  };
}

function chesscom(): Fetch & { urls: string[] } {
  const urls: string[] = [];
  const archives = ['2025/10', '2025/12', '2026/11', '2026/12'].map(
    (m) => `https://api.chess.com/pub/player/bob/games/${m}`,
  );
  const fn = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    if (url.endsWith('/stats')) {
      return Response.json({ chess_blitz: { last: { rating: 1500 } } });
    }
    if (url.endsWith('/archives')) return Response.json({ archives });
    const month = url.slice(-7);
    const games =
      month === '2026/12'
        ? [chesscomGame(1, '2026-12-01T10:00:00Z', true, true)]
        : month === '2026/11'
          ? [chesscomGame(2, '2026-11-20T10:00:00Z', false), { url: 'broken' }]
          : [
              chesscomGame(3, '2025-12-01T10:00:00Z', true),
              chesscomGame(4, '2025-12-20T10:00:00Z', true),
            ];
    return Response.json({ games });
  }) as Fetch & { urls: string[] };
  fn.urls = urls;
  return fn;
}

describe('scout fetch', () => {
  it('reads the last twelve months from chess.com and builds the tree', async () => {
    const memory = memoryStore('chesscom', 'quick');
    const fetchFn = chesscom();
    expect(await fetchScout(deps(memory.store, fetchFn), 's1')).toEqual({ next: null });

    expect(fetchFn.urls.some((u) => u.endsWith('2025/10'))).toBe(false);
    expect(memory.scout).toMatchObject({
      status: 'ready',
      displayName: 'Bob',
      ratings: { blitz: 1500 },
      games: 3,
      builtAt: NOW,
      style: expect.objectContaining({ version: 1, games: 3, engine: null }),
      report: expect.objectContaining({ version: 1 }),
    });
    expect(memory.games().map((g) => [g.externalId.slice(-1), g.color, g.opponent])).toEqual([
      ['1', 'white', 'eve'],
      ['2', 'black', 'eve'],
      ['4', 'white', 'eve'],
    ]);
    expect(memory.games()[0]).toMatchObject({ accuracy: 91.5, rating: 1500, evals: null });
    expect(memory.games()[1]).toMatchObject({ accuracy: null, rating: 1500, result: '1-0' });

    const e4 = memory.positions().filter((p) => p.uci === 'e2e4');
    expect(e4).toEqual([
      expect.objectContaining({ color: 'white', san: 'e4', white: 2, draws: 0, black: 0 }),
      expect.objectContaining({ color: 'black', san: 'e4', white: 1, draws: 0, black: 0 }),
    ]);
  });

  it('fails an unknown player', async () => {
    const memory = memoryStore('chesscom', 'quick');
    const fetchFn = (async () => new Response('', { status: 404 })) as unknown as Fetch;
    expect(await fetchScout(deps(memory.store, fetchFn), 's1')).toEqual({ next: null });
    expect(memory.scout).toMatchObject({ status: 'failed', error: 'not-found' });
  });

  it('keeps the Lichess server analysis of analysed games', async () => {
    const memory = memoryStore('lichess', 'quick');
    const urls: string[] = [];
    const game = (id: string, analysis?: unknown[]) =>
      JSON.stringify({
        id,
        variant: 'standard',
        speed: 'blitz',
        lastMoveAt: Date.parse('2026-11-01T00:00:00Z'),
        pgn: pgn('eve', 'Bob', '1-0'),
        players: {
          white: { user: { name: 'eve' }, rating: 1600 },
          black: { user: { name: 'Bob' }, rating: 1650, analysis: { accuracy: 55 } },
        },
        ...(analysis && { analysis }),
      });
    // Six evaluations for seven moves: none after the mate.
    const evals = [
      { eval: 30 },
      { eval: 25 },
      { eval: 40 },
      { eval: 20 },
      { eval: 300 },
      { mate: 1 },
    ];
    const fetchFn = (async (input: string | URL | Request) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/api/user/')) {
        return Response.json({ username: 'Bob', perfs: { blitz: { games: 9, rating: 1650 } } });
      }
      return new Response(`${game('a', evals)}\n${game('b')}\n`);
    }) as Fetch;
    await fetchScout(deps(memory.store, fetchFn), 's1');

    const params = new URL(urls[1]!).searchParams;
    expect(params.get('since')).toBe(String(Date.parse('2025-12-03T12:00:00Z')));
    expect(params.get('max')).toBe('300');
    expect(params.get('evals')).toBe('true');
    expect(memory.scout).toMatchObject({ displayName: 'Bob', ratings: { blitz: 1650 } });
    expect(memory.games()[0]).toMatchObject({
      color: 'black',
      accuracy: 55,
      evals: [30, 25, 40, 20, 300, 9999, 9999],
      evalSource: 'site',
    });
    expect(memory.games()[1]).toMatchObject({ evals: null, evalSource: null });
  });
});

describe('scout engine pass', () => {
  it('runs a standard pass on the latest games, then gets ready', async () => {
    const memory = memoryStore('chesscom', 'standard');
    const d = deps(memory.store, chesscom());
    expect(await fetchScout(d, 's1')).toEqual({ next: 'analyse' });
    expect(memory.scout.status).toBe('analysing');

    for (let i = 0; i < 3; i++)
      expect(await analyseScoutGame(d, 's1')).toEqual({ next: 'analyse' });
    expect(await analyseScoutGame(d, 's1')).toEqual({ next: null });
    expect(memory.scout.status).toBe('ready');
    for (const game of memory.games()) {
      expect(game).toMatchObject({ evalSource: 'engine', evalDepth: 10, classes: null });
      expect(game.evals).toHaveLength(7);
    }
    expect(memory.games()[0]!.accuracy).toBeGreaterThan(0);
    expect(memory.scout.style).toMatchObject({ engine: { games: 3 } });
  });

  it('waits behind the players’ own analysis on a deep pass', async () => {
    const memory = memoryStore('chesscom', 'deep');
    await fetchScout(deps(memory.store, chesscom()), 's1');
    expect(await analyseScoutGame(deps(memory.store, chesscom(), true), 's1')).toEqual({
      next: 'analyse',
      delayMs: SCOUT_BUSY_DELAY_MS,
    });
    expect(memory.games().every((g) => g.evals === null)).toBe(true);

    await analyseScoutGame(deps(memory.store, chesscom()), 's1');
    expect(memory.games()[0]).toMatchObject({ evalDepth: 18 });
    expect(memory.games()[0]!.classes).toHaveLength(7);
  });

  it('marks a game it cannot read as done', async () => {
    const memory = memoryStore('chesscom', 'standard');
    const d = deps(memory.store, chesscom());
    await fetchScout(d, 's1');
    memory.games()[0]!.pgn = 'broken';
    await analyseScoutGame(d, 's1');
    expect(memory.games()[0]).toMatchObject({ evals: [], evalSource: 'engine' });
  });

  it('does nothing for a scout that is not analysing', async () => {
    const memory = memoryStore('chesscom', 'standard');
    expect(await analyseScoutGame(deps(memory.store, chesscom()), 's1')).toEqual({ next: null });
  });
});

describe('scoutTree', () => {
  it('counts each move with its games’ results, per colour', () => {
    const game = (color: 'white' | 'black', result: '1-0' | '0-1' | '1/2-1/2') =>
      ({ color, result, pgn: pgn('a', 'b', result, `1. d4 d5 ${result}`) }) as Game;
    const rows = scoutTree([game('white', '1-0'), game('white', '1/2-1/2'), game('black', '0-1')]);
    expect(rows.filter((r) => r.uci === 'd2d4')).toEqual([
      expect.objectContaining({ color: 'white', white: 1, draws: 1, black: 0 }),
      expect.objectContaining({ color: 'black', white: 0, draws: 0, black: 1 }),
    ]);
  });
});
