import { describe, expect, it } from 'vitest';
import { ApiError } from '../players/api.js';
import { THREE_POLL_MS, threePolling } from './three.js';

describe('threePolling', () => {
  const ready = {
    status: 'ready' as const,
    gameId: 'g',
    three: { lang: 'en' as const, things: [], source: 'facts' as const, createdAt: '' },
    limited: false,
  };

  it('asks again while the game is not stored or not analysed', () => {
    expect(threePolling(undefined, null, false)).toBe(THREE_POLL_MS);
    expect(threePolling({ status: 'pending', gameId: 'g' }, null, false)).toBe(THREE_POLL_MS);
    expect(threePolling(undefined, new ApiError(404, null), false)).toBe(THREE_POLL_MS);
  });

  it('stops once ready, on another error or after waiting too long', () => {
    expect(threePolling(ready, null, false)).toBe(false);
    expect(threePolling(undefined, new ApiError(409, null), false)).toBe(false);
    expect(threePolling({ status: 'pending', gameId: 'g' }, null, true)).toBe(false);
  });
});
