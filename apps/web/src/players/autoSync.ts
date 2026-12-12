import type { PlayerView } from '@sparring/shared';
import { isBusy } from './busy.js';

/** Opening Home looks for new games when the last sync is older than this. */
export const AUTO_SYNC_AFTER_MS = 6 * 60 * 60 * 1000;

export const shouldAutoSync = (player: PlayerView, now: Date) =>
  player.canEdit &&
  Boolean(player.chesscomUsername ?? player.lichessUsername) &&
  !isBusy(player) &&
  (player.lastSyncAt === null ||
    now.getTime() - new Date(player.lastSyncAt).getTime() > AUTO_SYNC_AFTER_MS);

/** A tab starts another automatic sync only once the last one ended and is itself old, so a failing sync does not loop. */
export const mayStartAutoSync = (
  last: { started: number; until: number } | undefined,
  now: number,
) => !last || (now >= last.until && now - last.started > AUTO_SYNC_AFTER_MS);
