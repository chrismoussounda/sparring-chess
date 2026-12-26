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
  const linked = { chesscomUsername, lichessUsername };
  const gamesOf = (source: string, username: string) =>
    games.filter(
      (g) =>
        g.source === source && [g.white, g.black].some((name) => name.toLowerCase() === username),
    );
  const store: SyncStore = {
    player: async () => ({ ...linked }),
    importState: async (_p, source) => {
      if (!states.has(source))
        states.set(source, {
          doneArchives: [],
          etags: {},
          lastGameAt: null,
          oldestGameAt: null,
          complete: false,
        });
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
    countGames: async (_p, source, username) => gamesOf(source, username).length,
    newestGameAt: async (_p, source, username) =>
      gamesOf(source, username).reduce<Date | null>(
        (at, g) => (!at || g.playedAt > at ? g.playedAt : at),
        null,
      ),
    oldestGameAt: async (_p, source, username) =>
      gamesOf(source, username).reduce<Date | null>(
        (at, g) => (!at || g.playedAt < at ? g.playedAt : at),
        null,
      ),
    markSynced: async () => {},
    markFirstOnline: async (_p, limit) => {
      firstOnline.push(limit);
      return 0;
    },
    activePlayers: async () => [],
  };
  return { store, states, games, firstOnline, linked };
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

  it('imports the past of an account linked in place of another one', async () => {
    const { store, games } = memoryStore();
    games.push(
      ...[1, 2, 3].map((n) => ({
        playerId: 'p1',
        source: 'chesscom' as const,
        externalId: `old-${n}`,
        pgn: '',
        white: 'Before',
        black: 'eve',
        result: '1-0' as const,
        playedAt: new Date('2026-12-01T00:00:00Z'),
        myColor: 'white' as const,
      })),
    );
    const { fetchFn } = chesscom();
    const deps = { store, fetch: fetchFn, log, maxGames: 3, enqueueAnalysis: async () => {} };
    expect(await syncPlayer(deps, 'p1')).toEqual({ added: 3 });
  });

  it('leaves out a site unlinked while the other one was read', async () => {
    const { store, states, linked } = memoryStore('bob_l');
    const { fetchFn } = chesscom();
    const unlinking = (async (input: string | URL | Request, init?: RequestInit) => {
      if (String(input).endsWith('/stats')) linked.lichessUsername = null;
      return fetchFn(input, init);
    }) as Fetch;
    const deps = { store, fetch: unlinking, log, maxGames: 9, enqueueAnalysis: async () => {} };
    await syncPlayer(deps, 'p1');
    expect([...states.keys()]).toEqual(['chesscom']);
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

describe('Lichess games', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const T0 = Date.parse('2026-06-01T00:00:00Z');
  interface Played {
    id: string;
    start: number;
    end: number;
    slow?: boolean;
  }
  const live = (n: number): Played => ({
    id: `g${n}`,
    start: T0 + n * DAY,
    end: T0 + n * DAY + 60_000,
  });

  /** Answers like Lichess: newest first, `since` and `until` compared with the start. */
  function lichess(played: Played[], cutAfter = Infinity) {
    const site = { played, cutAfter };
    const fetchFn = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (!url.pathname.startsWith('/api/games'))
        return Response.json({ username: 'bob_l', perfs: {} });
      const query = (name: string, otherwise: number) =>
        Number(url.searchParams.get(name) ?? otherwise);
      const lines = site.played
        .filter((g) => g.start >= query('since', 0) && g.start < query('until', Infinity))
        .filter((g) => g.slow || !url.searchParams.has('perfType'))
        .sort((a, b) => b.start - a.start)
        .slice(0, query('max', Infinity))
        .map((g) =>
          JSON.stringify({
            id: g.id,
            variant: 'standard',
            createdAt: g.start,
            lastMoveAt: g.end,
            pgn: pgn(1).replace('"bob"', '"bob_l"'),
            players: { white: { user: { name: 'bob_l' } }, black: { user: { name: 'eve' } } },
          }),
        );
      let sent = 0;
      return new Response(
        new ReadableStream({
          pull(controller) {
            if (sent >= site.cutAfter) return controller.error(new Error('cut'));
            if (sent >= lines.length) return controller.close();
            controller.enqueue(new TextEncoder().encode(`${lines[sent++]}\n`));
          },
        }),
      );
    }) as Fetch;
    return { site, fetchFn };
  }

  function setup(played: Played[], maxGames = 300) {
    const memory = memoryStore('bob_l', null);
    const { site, fetchFn } = lichess(played);
    const sync = (older = false) =>
      syncPlayer(
        { store: memory.store, fetch: fetchFn, log, maxGames, enqueueAnalysis: async () => {} },
        'p1',
        older,
      );
    return { ...memory, site, sync, ids: () => memory.games.map((g) => g.externalId) };
  }

  it('keeps what a cut download brought, then fills the rest without a gap', async () => {
    const { site, sync, states, ids } = setup(Array.from({ length: 120 }, (_, n) => live(n)));
    site.cutAfter = 70;
    await sync();
    expect(states.get('lichess')).toMatchObject({ status: 'failed', lastGameAt: null });
    expect(ids()).toHaveLength(50);
    site.cutAfter = Infinity;
    await sync();
    expect(new Set(ids()).size).toBe(120);
    expect(ids()).toHaveLength(120);
    expect(states.get('lichess')).toMatchObject({ status: 'idle', error: null, complete: true });
  });

  it('brings older games only when asked, until none is left', async () => {
    const { sync, states, ids } = setup([1, 2, 3, 4, 5].map(live), 2);
    await sync();
    expect(ids()).toEqual(['g5', 'g4']);
    await sync();
    expect(ids()).toHaveLength(2);
    await sync(true);
    expect(ids()).toEqual(['g5', 'g4', 'g3', 'g2']);
    expect(states.get('lichess')).toMatchObject({ complete: false });
    await sync(true);
    expect(ids()).toEqual(['g5', 'g4', 'g3', 'g2', 'g1']);
    expect(states.get('lichess')).toMatchObject({ complete: true });
  });

  it('finds where to go back from for an import made before it was recorded', async () => {
    const { sync, states, ids } = setup([1, 2, 3].map(live), 2);
    await sync();
    states.set('lichess', { ...states.get('lichess')!, oldestGameAt: null });
    await sync(true);
    expect(ids()).toEqual(['g3', 'g2', 'g1']);
  });

  it('imports a correspondence game begun long before the last import', async () => {
    const { site, sync, ids } = setup([live(40)]);
    await sync();
    site.played.push({ id: 'slow', start: T0 - 200 * DAY, end: T0 + 50 * DAY, slow: true });
    // Over before the last import: it waits for the player to ask for older games.
    site.played.push({ id: 'old', start: T0 - 200 * DAY, end: T0 - 100 * DAY, slow: true });
    await sync();
    expect(ids()).toEqual(['g40', 'slow']);
  });
});
