import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDevice } from '../players/device.js';
import { askCoach, type AskBody } from './api.js';

afterEach(() => {
  vi.unstubAllGlobals();
  setDevice(null);
});

describe('askCoach', () => {
  it('asks for the device player, so the quota follows them', async () => {
    const fetch = vi.fn(
      async () => new Response('{"type":"done","text":"Play e5.","source":"llm"}\n'),
    );
    vi.stubGlobal('fetch', fetch);
    setDevice({ username: 'mchris105', token: 'abc' });
    const body: AskBody = { fen: 'x', question: 'Hi', history: [], lang: 'en', tone: 'neutral' };
    expect(await askCoach(body, () => {})).toBe('Play e5.');
    expect(fetch).toHaveBeenCalledWith(
      '/api/coach/ask',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.objectContaining({
          'x-sparring-player': 'mchris105',
          authorization: 'Bearer abc',
        }),
      }),
    );
  });
});
