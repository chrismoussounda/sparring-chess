import { ApiError } from '../players/api.js';

export type ExplorerFailure = 'busy' | 'notConnected' | 'failed';

/** 403 is the explorer waiting for a Lichess account, as on the desktop app before one is allowed. */
export function explorerFailure(error: unknown): ExplorerFailure {
  if (!(error instanceof ApiError)) return 'failed';
  if (error.status === 503) return 'busy';
  return error.status === 403 ? 'notConnected' : 'failed';
}
