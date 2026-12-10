import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  createPlayer,
  fetchExport,
  linkPlayer,
  retryFailedAnalyses,
  setPlayerLevel,
  linkRefusal,
} from './api.js';
import { retryAnalysis } from '../games/api.js';
import { setDevice } from './device.js';

afterEach(() => {
  vi.unstubAllGlobals();
  setDevice(null);
});

describe('fetchExport', () => {
  it("sends the device's headers and returns the file", async () => {
    setDevice({ username: 'mchris105', token: 'abc' });
    const fetch = vi.fn(async () => new Response('[Event "a"]'));
    vi.stubGlobal('fetch', fetch);
    const blob = await fetchExport('mchris105', 'pgn');
    expect(await blob.text()).toBe('[Event "a"]');
    expect(fetch).toHaveBeenCalledWith('/api/players/mchris105/export.pgn', {
      credentials: 'include',
      headers: { 'x-sparring-player': 'mchris105', authorization: 'Bearer abc' },
    });
  });

  it('throws the status when the API refuses', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 403 }));
    await expect(fetchExport('mchris105', 'json')).rejects.toEqual(new ApiError(403));
  });
});

describe('player writes', () => {
  const calls = () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({}));
    vi.stubGlobal('fetch', fetch);
    return fetch;
  };

  it('creates a Sparring-only player from a name', async () => {
    const fetch = calls();
    await createPlayer({ name: 'Ana', new: true });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/players');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ name: 'Ana', new: true });
  });

  it('changes the level by handle', async () => {
    setDevice({ username: 'ana.k7', token: 'abc' });
    const fetch = calls();
    await setPlayerLevel('ana.k7', 'standard');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/players/ana.k7');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body as string)).toEqual({ level: 'standard' });
    expect(new Headers(init.headers).get('x-sparring-player')).toBe('ana.k7');
  });

  it('links a site by handle', async () => {
    const fetch = calls();
    await linkPlayer('ana.k7', 'chesscom', 'ana_plays');
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('/api/players/ana.k7/link');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ source: 'chesscom', username: 'ana_plays' });
  });

  it('puts failed analyses back in the queue', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ queued: 2 }));
    vi.stubGlobal('fetch', fetch);
    expect(await retryFailedAnalyses('ana.k7')).toEqual({ queued: 2 });
    expect(await retryAnalysis('g1')).toEqual({ queued: 2 });
    expect(fetch.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ['/api/players/ana.k7/analyse', 'POST'],
      ['/api/games/g1/analyse', 'POST'],
    ]);
  });

  it('keeps the refusal body of a 409', async () => {
    const refused = { error: 'taken', handle: 'ana_plays' };
    vi.stubGlobal('fetch', async () => Response.json(refused, { status: 409 }));
    await expect(linkPlayer('ana.k7', 'chesscom', 'ana_plays')).rejects.toEqual(
      new ApiError(409, refused),
    );
  });
});

describe('linkRefusal', () => {
  it('reads the refusal from a 409 body only', () => {
    expect(linkRefusal(new ApiError(409, { error: 'taken', handle: 'bob' }))).toEqual({
      error: 'taken',
      handle: 'bob',
    });
    expect(linkRefusal(new ApiError(409, {}))).toBeNull();
    expect(linkRefusal(new ApiError(404, { error: 'taken' }))).toBeNull();
    expect(linkRefusal(new Error('x'))).toBeNull();
  });
});
