import type { PlayerView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { AUTO_SYNC_AFTER_MS, shouldAutoSync } from './autoSync.js';

const now = new Date('2026-12-10T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

const player = (patch: Partial<PlayerView> = {}): PlayerView =>
  ({
    canEdit: true,
    chesscomUsername: 'bob',
    lichessUsername: null,
    lastSyncAt: ago(AUTO_SYNC_AFTER_MS + 1),
    games: { total: 10, analysed: 10, pending: 0, failed: 0 },
    imports: [{ status: 'done' }],
    ...patch,
  }) as unknown as PlayerView;

describe('shouldAutoSync', () => {
  it('syncs a linked player whose last sync is old or missing', () => {
    expect(shouldAutoSync(player(), now)).toBe(true);
    expect(shouldAutoSync(player({ lastSyncAt: null }), now)).toBe(true);
    expect(shouldAutoSync(player({ chesscomUsername: null, lichessUsername: 'bob' }), now)).toBe(
      true,
    );
  });

  it('waits while the last sync is recent', () => {
    expect(shouldAutoSync(player({ lastSyncAt: ago(AUTO_SYNC_AFTER_MS - 1) }), now)).toBe(false);
  });

  it('skips players this device cannot edit, unlinked players and busy players', () => {
    expect(shouldAutoSync(player({ canEdit: false }), now)).toBe(false);
    expect(shouldAutoSync(player({ chesscomUsername: null }), now)).toBe(false);
    expect(
      shouldAutoSync(
        player({ games: { total: 10, analysed: 8, pending: 2, failed: 0 } } as Partial<PlayerView>),
        now,
      ),
    ).toBe(false);
  });
});
