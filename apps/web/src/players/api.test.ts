import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchExport } from './api.js';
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
