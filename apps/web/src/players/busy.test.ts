import type { PlayerView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { isBusy } from './busy.js';

const player = (pending: number, status: 'running' | 'done'): PlayerView =>
  ({
    games: { total: 10, analysed: 10 - pending, pending, failed: 0 },
    imports: [{ status }],
  }) as unknown as PlayerView;

describe('isBusy', () => {
  it('is true while games wait for analysis or an import runs', () => {
    expect(isBusy(player(2, 'done'))).toBe(true);
    expect(isBusy(player(0, 'running'))).toBe(true);
    expect(isBusy(player(0, 'done'))).toBe(false);
  });
});
