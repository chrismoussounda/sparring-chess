import { describe, expect, it } from 'vitest';
import {
  chesscomArchive,
  chesscomPlayer,
  chesscomRatings,
  lichessGames,
  lichessGamesUrl,
  lichessUser,
  RateLimited,
  type Fetch,
} from './remote.js';

function fakeFetch(
  handler: (url: string, headers: Record<string, string>) => Response,
): Fetch & { calls: { url: string; headers: Record<string, string> }[] } {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, headers });
    return handler(url, headers);
  }) as Fetch & { calls: typeof calls };
  fn.calls = calls;
  return fn;
}

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' }, ...init });

describe('chess.com', () => {
  it('finds a player and sends the user agent', async () => {
    const fetchFn = fakeFetch(() => json({ username: 'MChris105' }));
    expect(await chesscomPlayer(fetchFn, 'mchris105')).toEqual({
      username: 'mchris105',
      location: null,
    });
    expect(fetchFn.calls[0]!.headers['User-Agent']).toMatch(/^Sparring/);
  });

  it('reads the profile Location field', async () => {
    const fetchFn = fakeFetch(() =>
      json({ username: 'mchris105', location: 'Paris sparring-7Q4K' }),
    );
    expect((await chesscomPlayer(fetchFn, 'mchris105'))?.location).toBe('Paris sparring-7Q4K');
  });

  it('returns null for an unknown player and throws on 429', async () => {
    expect(
      await chesscomPlayer(
        fakeFetch(() => json({}, { status: 404 })),
        'x',
      ),
    ).toBeNull();
    const limited = fakeFetch(
      () => new Response('', { status: 429, headers: { 'retry-after': '5' } }),
    );
    await expect(chesscomPlayer(limited, 'x')).rejects.toEqual(new RateLimited(5000));
  });

  it('reads the current rating per time class', async () => {
    const fetchFn = fakeFetch(() =>
      json({
        chess_blitz: { last: { rating: 1510 }, best: { rating: 1600 } },
        chess_daily: { last: { rating: 1200 } },
        tactics: { highest: { rating: 2000 } },
      }),
    );
    expect(await chesscomRatings(fetchFn, 'bob')).toEqual({ blitz: 1510, daily: 1200 });
    expect(fetchFn.calls[0]!.url).toBe('https://api.chess.com/pub/player/bob/stats');
    expect(
      await chesscomRatings(
        fakeFetch(() => json({}, { status: 404 })),
        'x',
      ),
    ).toBeNull();
  });

  it('revalidates an archive with its ETag and skips games it cannot read', async () => {
    const fetchFn = fakeFetch((_url, headers) =>
      headers['If-None-Match'] === 'W/"1"'
        ? new Response(null, { status: 304 })
        : json({ games: [{ url: 'bad' }] }, { headers: { etag: 'W/"1"' } }),
    );
    const first = await chesscomArchive(fetchFn, 'https://api.chess.com/a');
    expect(first).toEqual({ changed: true, etag: 'W/"1"', games: [], invalid: 1 });
    expect(await chesscomArchive(fetchFn, 'https://api.chess.com/a', 'W/"1"')).toEqual({
      changed: false,
    });
  });
});

describe('Lichess', () => {
  it('asks for PGN, clocks and openings since a date', () => {
    const url = new URL(lichessGamesUrl('bob', { since: 5, max: 10 }));
    expect(url.pathname).toBe('/api/games/user/bob');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      pgnInJson: 'true',
      clocks: 'true',
      opening: 'true',
      since: '5',
      max: '10',
    });
  });

  it('asks for the server analysis when wanted', () => {
    const params = new URL(lichessGamesUrl('bob', { analysis: true })).searchParams;
    expect(params.get('evals')).toBe('true');
    expect(params.get('accuracy')).toBe('true');
  });

  it('reads the ratings of played perfs and refuses closed accounts', async () => {
    const fetchFn = fakeFetch(() =>
      json({
        username: 'Bob',
        perfs: {
          blitz: { games: 40, rating: 1700 },
          correspondence: { games: 2, rating: 1550 },
          rapid: { games: 0, rating: 1500 },
          puzzle: { games: 900, rating: 2100 },
          storm: { runs: 3, score: 20 },
        },
      }),
    );
    expect(await lichessUser(fetchFn, 'bob')).toEqual({
      username: 'Bob',
      ratings: { blitz: 1700, daily: 1550 },
    });
    expect(fetchFn.calls[0]!.url).toBe('https://lichess.org/api/user/bob');
    expect(
      await lichessUser(
        fakeFetch(() => json({ username: 'x', disabled: true })),
        'x',
      ),
    ).toBe(null);
    expect(
      await lichessUser(
        fakeFetch(() => json({}, { status: 404 })),
        'x',
      ),
    ).toBeNull();
  });

  it('streams NDJSON across chunk boundaries', async () => {
    const body = new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder();
        controller.enqueue(encoder.encode('{"id":"a"}\n{"id"'));
        controller.enqueue(encoder.encode(':"b"}\n'));
        controller.close();
      },
    });
    const fetchFn = fakeFetch(() => new Response(body));
    const ids: unknown[] = [];
    for await (const game of lichessGames(fetchFn, 'bob')) ids.push(game);
    expect(ids).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(fetchFn.calls[0]!.headers.Accept).toBe('application/x-ndjson');
  });
});
