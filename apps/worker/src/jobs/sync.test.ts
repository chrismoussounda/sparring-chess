import type { ImportState, NewGame, SyncStore } from '@sparring/db';
import type { Fetch } from '@sparring/import';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { FIRST_ONLINE_GAMES, syncPlayer } from './sync.js';

function memoryStore(
  lichessUsername: string | null = null,
  chesscomUsername: string | null = 'bob',
) {
  const states = new Map<string, ImportState & { status?: string; error?: string | null }>();
  const games: NewGame[] = [];
  const firstOnline: number[] = [];
  const store: SyncStore = {
    player: async () => ({ chesscomUsername, lichessUsername }),
    importState: async (_p, source) => {
      if (!states.has(source))
        states.set(source, { doneArchives: [], etags: {}, lastGameAt: null });
      return { ...states.get(source)! };
    },
    saveImport: async (_p, source, patch) => {
      states.set(source, { ...states.get(source)!, ...patch });
    },
    insertGames: async (rows) => {
      const fresh = rows.filter((r) => !games.some((g) => g.externalId === r.externalId));
      games.push(...fresh);
      return fresh.length;
    },
    countGames: async (_p, source) => games.filter((g) => g.source === source).length,
    newestGameAt: async (_p, source) =>
      games
        .filter((g) => g.source === source)
        .reduce<Date | null>((at, g) => (!at || g.playedAt > at ? g.playedAt : at), null),
    markSynced: async () => {},
    markFirstOnline: async (_p, limit) => {
      firstOnline.push(limit);
      return 0;
    },
    activePlayers: async () => [],
  };
  return { store, states, games, firstOnline };
}

const pgn = (n: number) =>
  `[White "bob"]\n[Black "eve"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0 {${n}}`;
const chesscomGame = (month: string, n: number) => ({
  url: `https://www.chess.com/game/live/${month}-${n}`,
  pgn: pgn(n),
  end_time: Date.parse(`${month.replace('/', '-')}-0${n}T12:00:00Z`) / 1000,
  rules: 'chess',
  white: { username: 'bob', rating: 1000, result: 'win' },
  black: { username: 'eve', rating: 1000, result: 'checkmated' },
});

const archiveUrl = (m: string) => `https://api.chess.com/pub/player/bob/games/${m}`;
const ARCHIVES = ['2026/10', '2026/11'].map(archiveUrl);

function chesscom(rateLimitFirst = false, archives = ARCHIVES, statsStatus = 200) {
  const calls: string[] = [];
  let limited = rateLimitFirst;
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push(`${url}${headers['If-None-Match'] ? ' (etag)' : ''}`);
    if (limited) {
      limited = false;
      return new Response('', { status: 429, headers: { 'retry-after': '1' } });
    }
    if (url.endsWith('/archives')) return Response.json({ archives });
    if (url.endsWith('/stats'))
      return statsStatus === 200
        ? Response.json({
            chess_rapid: { last: { rating: 1068 } },
            chess_blitz: { last: { rating: 950 } },
          })
        : new Response('', { status: statsStatus });
    if (url.startsWith('https://lichess.org/api/user/'))
      return Response.json({ username: 'bob_l', perfs: { rapid: { rating: 1500, games: 12 } } });
    if (url.startsWith('https://lichess.org')) {
      const line = JSON.stringify({
        id: 'li1',
        variant: 'standard',
        lastMoveAt: Date.parse('2026-11-20T00:00:00Z'),
        pgn: pgn(9).replace('"bob"', '"bob_l"'),
        players: { white: { user: { name: 'bob_l' } }, black: { user: { name: 'eve' } } },
      });
      return new Response(`${line}\n`);
    }
    if (headers['If-None-Match']) return new Response(null, { status: 304 });
    const month = url.slice(-7);
    return Response.json(
      { games: [chesscomGame(month, 1), chesscomGame(month, 2)] },
      { headers: { etag: `W/"${month}"` } },
    );
  }) as Fetch;
  return { fetchFn, calls };
}

const log = pino({ level: 'silent' });

describe('syncPlayer', () => {
  it('imports newest first up to the cap, then only revalidates', async () => {
    const { store, states, games, firstOnline } = memoryStore();
    const { fetchFn, calls } = chesscom();
    const analysed: string[] = [];
    const deps = {
      store,
      fetch: fetchFn,
      log,
      maxGames: 3,
      enqueueAnalysis: async (id: string) => void analysed.push(id),
      now: () => new Date('2026-11-15T00:00:00Z'),
    };

    expect(await syncPlayer(deps, 'p1')).toEqual({ added: 3 });
    expect(games.map((g) => g.externalId)).toEqual([
      'https://www.chess.com/game/live/2026/11-2',
      'https://www.chess.com/game/live/2026/11-1',
      'https://www.chess.com/game/live/2026/10-2',
    ]);
    expect(states.get('chesscom')).toMatchObject({ doneArchives: [ARCHIVES[0]], status: 'idle' });
    // October was cut by the cap: no etag kept, so a later read sees all of it.
    expect(Object.keys(states.get('chesscom')!.etags)).toEqual([ARCHIVES[1]]);
    expect(analysed).toEqual(['p1']);
    expect(firstOnline).toEqual([FIRST_ONLINE_GAMES]);

    calls.length = 0;
    expect(await syncPlayer(deps, 'p1')).toEqual({ added: 0 });
    expect(calls).toEqual([
      'https://api.chess.com/pub/player/bob/games/archives',
      `${ARCHIVES[1]} (etag)`,
      'https://api.chess.com/pub/player/bob/stats',
    ]);
  });

  it('saves each site rating apart from the games', async () => {
    const { store, states } = memoryStore('bob_l');
    const at = new Date('2026-11-15T00:00:00Z');
    const deps = {
      store,
      fetch: chesscom().fetchFn,
      log,
      maxGames: 10,
      enqueueAnalysis: async () => {},
      now: () => at,
    };
    await syncPlayer(deps, 'p1');
    expect(states.get('chesscom')).toMatchObject({
      ratings: { rapid: 1068, blitz: 950 },
      ratingsAt: at,
      status: 'idle',
    });
    expect(states.get('lichess')).toMatchObject({ ratings: { rapid: 1500 }, status: 'idle' });
  });

  it('keeps the last rating and the import when the rating read fails', async () => {
    const { store, states, games } = memoryStore();
    const deps = (statsStatus: number) => ({
      store,
      fetch: chesscom(false, ARCHIVES, statsStatus).fetchFn,
      log,
      maxGames: 10,
      enqueueAnalysis: async () => {},
      now: () => new Date('2026-11-15T00:00:00Z'),
    });
    await syncPlayer(deps(200), 'p1');
    await syncPlayer(deps(500), 'p1');
    expect(games).toHaveLength(4);
    expect(states.get('chesscom')).toMatchObject({
      ratings: { rapid: 1068, blitz: 950 },
      status: 'idle',
      error: null,
    });
  });

  it('keeps importing new games once the cap is reached', async () => {
    const { store, games } = memoryStore();
    const deps = (archives: string[], now: string) => ({
      store,
      fetch: chesscom(false, archives).fetchFn,
      log,
      maxGames: 3,
      enqueueAnalysis: async () => undefined,
      now: () => new Date(now),
    });
    await syncPlayer(deps(ARCHIVES, '2026-11-15T00:00:00Z'), 'p1');
    expect(games).toHaveLength(3);

    // Two months later, both new archives come in although the player is at the cap.
    const later = [...ARCHIVES, archiveUrl('2026/12'), archiveUrl('2027/01')];
    expect(await syncPlayer(deps(later, '2027-01-20T00:00:00Z'), 'p1')).toEqual({ added: 4 });
    expect(games.map((g) => g.externalId).slice(3)).toEqual([
      'https://www.chess.com/game/live/2027/01-2',
      'https://www.chess.com/game/live/2027/01-1',
      'https://www.chess.com/game/live/2026/12-2',
      'https://www.chess.com/game/live/2026/12-1',
    ]);
    // Nothing older than what was stored: 2026/10-1 stays out.
    expect(games.some((g) => g.externalId.endsWith('2026/10-1'))).toBe(false);
  });

  it('waits out a 429 and also imports Lichess', async () => {
    const { store, games } = memoryStore('bob_l');
    const { fetchFn } = chesscom(true);
    const waits: number[] = [];
    await syncPlayer(
      {
        store,
        fetch: fetchFn,
        log,
        maxGames: 10,
        enqueueAnalysis: async () => {},
        sleep: async (ms) => void waits.push(ms),
        now: () => new Date('2026-11-15T00:00:00Z'),
      },
      'p1',
    );
    expect(waits).toEqual([1000]);
    expect(games.filter((g) => g.source === 'lichess').map((g) => g.myColor)).toEqual(['white']);
    expect(games.filter((g) => g.source === 'chesscom')).toHaveLength(4);
  });

  it('records a failed source and still queues analysis', async () => {
    const { store, states } = memoryStore();
    const failing = (async () => new Response('', { status: 500 })) as Fetch;
    const analysed: string[] = [];
    await syncPlayer(
      {
        store,
        fetch: failing,
        log,
        maxGames: 10,
        enqueueAnalysis: async (id) => void analysed.push(id),
      },
      'p1',
    );
    expect(states.get('chesscom')).toMatchObject({
      status: 'failed',
      error: 'chess.com answered 500',
    });
    expect(analysed).toEqual(['p1']);
  });

  it('skips a Sparring player with no linked account and imports only Lichess once linked', async () => {
    const { fetchFn, calls } = chesscom();
    const analysed: string[] = [];
    const deps = (store: SyncStore) => ({
      store,
      fetch: fetchFn,
      log,
      maxGames: 10,
      enqueueAnalysis: async (id: string) => void analysed.push(id),
      now: () => new Date('2026-11-15T00:00:00Z'),
    });

    const alone = memoryStore(null, null);
    expect(await syncPlayer(deps(alone.store), 'p1')).toEqual({ added: 0 });
    expect(calls).toEqual([]);
    expect(alone.states.size).toBe(0);
    expect(analysed).toEqual([]);

    const linked = memoryStore('bob_l', null);
    expect(await syncPlayer(deps(linked.store), 'p1')).toEqual({ added: 1 });
    expect([...linked.states.keys()]).toEqual(['lichess']);
    expect(calls.every((c) => c.startsWith('https://lichess.org'))).toBe(true);
  });
});
