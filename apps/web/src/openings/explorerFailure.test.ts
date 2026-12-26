import { describe, expect, it } from 'vitest';
import { ApiError } from '../players/api.js';
import { explorerFailure } from './explorerFailure.js';

describe('explorerFailure', () => {
  it.each([
    [403, 'notConnected'],
    [503, 'busy'],
    [502, 'failed'],
  ])('reads a %i answer as %s', (status, reason) => {
    expect(explorerFailure(new ApiError(status))).toBe(reason);
  });

  it('reads a lost connection as failed', () => {
    expect(explorerFailure(new TypeError('Failed to fetch'))).toBe('failed');
  });
});
