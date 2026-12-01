import { describe, expect, it } from 'vitest';
import {
  chesscomArchive,
  chesscomPlayer,
  lichessGames,
  lichessGamesUrl,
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
    expect(await chesscomPlayer(fetchFn, 'mchris105')).toEqual({ username: 'mchris105' });
    expect(fetchFn.calls[0]!.headers['User-Agent']).toMatch(/^Sparring/);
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
