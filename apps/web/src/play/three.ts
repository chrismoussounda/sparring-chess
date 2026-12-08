import type { ThreeThingsResponse } from '@sparring/shared';
import { ApiError } from '../players/api.js';

export const THREE_POLL_MS = 3000;
/** The server stores the game just after it ends and analyses it in about a minute. */
export const THREE_MAX_WAIT_MS = 4 * 60_000;

/** How soon to ask again: while the game is not stored or not analysed yet, unless given up. */
export function threePolling(
  data: ThreeThingsResponse | undefined,
  error: unknown,
  gaveUp: boolean,
): number | false {
  if (gaveUp) return false;
  if (error) return error instanceof ApiError && error.status === 404 ? THREE_POLL_MS : false;
  return !data || data.status === 'pending' ? THREE_POLL_MS : false;
}
