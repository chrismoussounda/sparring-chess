import { MemoryStore } from '@sparring/coach';
import { EXPLORER_SPEEDS } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import { LichessError, LichessNotConnected } from '../lichess/queue.js';
import { LichessExplorer } from './lichess.js';

const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const afterD4 = 'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq - 0 1';

const body = {
  white: 6,
  draws: 1,
  black: 3,
  moves: [
    {
      uci: 'e7e5',
      san: 'e5',
      averageRating: 1650,
      white: 4,
      draws: 1,
      black: 2,
      game: null,
      opening: { eco: 'C20', name: "King's Pawn Game" },
    },
  ],
  topGames: [],
  opening: { eco: 'B00', name: "King's Pawn Game" },
};

function fakeLichess(statuses: number[] = []) {
  const calls: { url: URL; auth: string | null }[] = [];
  let active = 0;
  let maxActive = 0;
  const fetch = (async (input: URL, init?: RequestInit) => {
    active += 1;
    maxActive = Math.max(maxActive, active);
    calls.push({ url: new URL(input), auth: new Headers(init?.headers).get('authorization') });
    await new Promise((resolve) => setTimeout(resolve, 5));
    active -= 1;
    const status = statuses.shift() ?? 200;
    return new Response(status === 200 ? JSON.stringify(body) : 'slow down', { status });
  }) as typeof globalThis.fetch;
  return { fetch, calls, maxActive: () => maxActive };
}

function explorer(fake: ReturnType<typeof fakeLichess>, clock = { now: 0 }) {
  const sleeps: number[] = [];
  const client = new LichessExplorer({
    token: 'secret',
    cache: new MemoryStore(),
    fetch: fake.fetch,
    now: () => clock.now,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.now += ms;
    },
  });
  return { client, sleeps };
}

describe('LichessExplorer', () => {
  it('asks for the player rating group with the server token', async () => {
    const fake = fakeLichess();
    const { client } = explorer(fake);
    const position = await client.position({ db: 'lichess', fen: afterE4, rating: 1530 });
    expect(position.moves[0]).toEqual({
      uci: 'e7e5',
      san: 'e5',
      white: 4,
      draws: 1,
      black: 2,
      averageRating: 1650,
      opening: { eco: 'C20', name: "King's Pawn Game" },
    });
    const [call] = fake.calls;
    expect(call?.auth).toBe('Bearer secret');
    expect(call?.url.pathname).toBe('/lichess');
    expect(call?.url.searchParams.get('ratings')).toBe('1400');
    expect(call?.url.searchParams.get('speeds')).toBe('blitz,classical,rapid');
    expect(call?.url.searchParams.get('fen')).toBe(afterE4);
  });

  it('uses the token connected now, and fails without asking while there is none', async () => {
    const fake = fakeLichess();
    let token: string | null = null;
    const client = new LichessExplorer({
      token: () => token,
      cache: new MemoryStore(),
      fetch: fake.fetch,
    });
    await expect(client.position({ db: 'lichess', fen: afterE4 })).rejects.toBeInstanceOf(
      LichessNotConnected,
    );
    expect(fake.calls).toHaveLength(0);
    token = 'connected';
    await client.position({ db: 'lichess', fen: afterE4 });
    expect(fake.calls[0]?.auth).toBe('Bearer connected');
  });

  it('forgets a connected token that Lichess refuses', async () => {
    let token: string | null = 'revoked';
    const client = new LichessExplorer({
      token: () => token,
      onUnauthorized: () => {
        token = null;
      },
      cache: new MemoryStore(),
      fetch: fakeLichess([401]).fetch,
    });
    await expect(client.position({ db: 'lichess', fen: afterE4 })).rejects.toMatchObject({
      status: 403,
    });
    expect(token).toBeNull();
  });

  it('asks again with the new token when the account changed during a lookup', async () => {
    let token = 'old';
    const sent: (string | null)[] = [];
    const refused = vi.fn();
    const { fetch } = fakeLichess();
    const client = new LichessExplorer({
      token: () => token,
      onUnauthorized: refused,
      cache: new MemoryStore(),
      fetch: async (url, init) => {
        sent.push(new Headers(init?.headers).get('authorization'));
        if (token === 'new') return fetch(url, init);
        token = 'new';
        return new Response(null, { status: 401 });
      },
    });
    await client.position({ db: 'lichess', fen: afterE4 });
    expect(sent).toEqual(['Bearer old', 'Bearer new']);
    expect(refused).not.toHaveBeenCalled();
  });

  it('sends nothing for the lookups still queued when the account is disconnected', async () => {
    let token: string | null = 'revoked';
    const fake = fakeLichess([401]);
    const client = new LichessExplorer({
      token: () => token,
      onUnauthorized: () => {
        token = null;
      },
      cache: new MemoryStore(),
      fetch: fake.fetch,
    });
    const results = await Promise.allSettled([
      client.position({ db: 'lichess', fen: afterE4 }),
      client.position({ db: 'lichess', fen: afterD4 }),
    ]);
    expect(results).toMatchObject([{ reason: { status: 403 } }, { reason: { status: 403 } }]);
    expect(fake.calls).toHaveLength(1);
  });

  it('sends one request at a time and answers repeats from the cache', async () => {
    const fake = fakeLichess();
    const { client } = explorer(fake);
    await Promise.all([
      client.position({ db: 'lichess', fen: afterE4 }),
      client.position({ db: 'lichess', fen: afterD4 }),
      client.position({ db: 'masters', fen: afterE4 }),
      client.position({ db: 'masters', fen: afterE4 }),
    ]);
    expect(fake.maxActive()).toBe(1);
    expect(fake.calls).toHaveLength(3);
    await client.position({ db: 'lichess', fen: afterE4.replace(' 0 1', ' 3 9') });
    expect(fake.calls).toHaveLength(3);
  });

  it('runs live lookups before the scans waiting in the queue', async () => {
    const fake = fakeLichess();
    const { client } = explorer(fake);
    const masters = { db: 'masters' as const, fen: afterE4 };
    await Promise.all([
      client.position({ db: 'lichess', fen: afterE4 }, { priority: 'low' }),
      client.position({ db: 'lichess', fen: afterD4 }, { priority: 'low' }),
      client.position({ db: 'masters', fen: afterD4 }, { priority: 'low' }),
      client.position(masters),
      client.position({ db: 'masters', fen: afterD4 }),
    ]);
    expect(fake.calls.map((c) => `${c.url.pathname} ${c.url.searchParams.get('fen')}`)).toEqual([
      `/lichess ${afterE4}`,
      `/masters ${afterE4}`,
      `/masters ${afterD4}`,
      `/lichess ${afterD4}`,
    ]);
  });

  it('waits a minute after a 429 before asking again', async () => {
    const fake = fakeLichess([429]);
    const { client, sleeps } = explorer(fake);
    const position = await client.position({ db: 'masters', fen: afterE4 });
    expect(position.white).toBe(6);
    expect(sleeps).toEqual([60_000]);
    expect(fake.calls).toHaveLength(2);
  });

  it('keeps the pause for the next queued request', async () => {
    const fake = fakeLichess([429, 429, 200]);
    const clock = { now: 0 };
    const { client, sleeps } = explorer(fake, clock);
    const first = client.position({ db: 'masters', fen: afterE4 });
    const second = client.position({ db: 'masters', fen: afterD4 });
    await expect(first).rejects.toEqual(
      new LichessError('the Lichess explorer is rate limiting us', 503),
    );
    await expect(second).resolves.toMatchObject({ white: 6 });
    expect(sleeps).toEqual([60_000, 60_000]);
  });

  it('turns callers away once too many wait', async () => {
    const fake = fakeLichess();
    const { client } = explorer(fake);
    const speedSets = Array.from({ length: 32 }, (_, n) =>
      EXPLORER_SPEEDS.filter((_, bit) => (n + 1) & (1 << bit)),
    );
    const results = await Promise.allSettled(
      speedSets.map((speeds) => client.position({ db: 'lichess', fen: afterE4, speeds })),
    );
    const refused = results.filter((r) => r.status === 'rejected');
    expect(refused).toHaveLength(2);
    expect(refused[0]).toMatchObject({ reason: { status: 503 } });
    expect(fake.calls).toHaveLength(30);
  });

  it('reports other failures as a bad gateway', async () => {
    const { client } = explorer(fakeLichess([500]));
    await expect(client.position({ db: 'masters', fen: afterE4 })).rejects.toMatchObject({
      status: 502,
    });
  });

  it('reports a timeout, a network failure and a broken answer as explorer errors', async () => {
    const failing = (fail: () => Promise<Response>) =>
      new LichessExplorer({
        token: 'secret',
        cache: new MemoryStore(),
        fetch: fail as typeof globalThis.fetch,
      }).position({ db: 'masters', fen: afterE4 });
    const timeout = () => Promise.reject(new DOMException('timed out', 'TimeoutError'));
    await expect(failing(timeout)).rejects.toMatchObject({ status: 503 });
    await expect(failing(() => Promise.reject(new TypeError('fetch failed')))).rejects.toThrow(
      LichessError,
    );
    await expect(failing(async () => new Response('<html>'))).rejects.toMatchObject({
      status: 502,
    });
  });

  it('writes castling with the king move', async () => {
    const fetch = (async () =>
      new Response(
        JSON.stringify({
          ...body,
          moves: [
            { ...body.moves[0], uci: 'e8h8', san: 'O-O' },
            { ...body.moves[0], uci: 'e8a8', san: 'O-O-O+' },
          ],
        }),
      )) as unknown as typeof globalThis.fetch;
    const { client } = explorer({ ...fakeLichess(), fetch });
    const position = await client.position({ db: 'masters', fen: afterE4 });
    expect(position.moves.map((move) => move.uci)).toEqual(['e8g8', 'e8c8']);
  });
});
