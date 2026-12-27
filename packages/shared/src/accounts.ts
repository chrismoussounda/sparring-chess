import type { SyncPlayerView } from './sync.schema.js';

/** A desktop app connected to the account. */
export interface AppConnectionView {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface AppTokenView {
  token: string;
  accountId: string;
  /** What to call the account in the app: its email, else its Lichess name. */
  name: string | null;
}

export interface OnlineSyncView {
  /**
   * `review`: the first sync waits for the player to see what it merges. `version`: the app and
   * the website do not have the same tables, so nothing is sent until both are up to date.
   */
  state: 'review' | 'running' | 'idle' | 'offline' | 'version' | 'failed';
  /** Rows sent and received by the sync that runs, or by the last one. */
  rows: number;
  syncedAt: string | null;
  /** The players whose handle a sync changed, the last ones at the end. */
  renames: { from: string; to: string; at: string }[];
}

/** What a first sync brings together. */
export interface OnlinePlayersView {
  here: SyncPlayerView[];
  online: SyncPlayerView[];
}

/** On the desktop app: the online account it is connected to. */
export interface OnlineConnectionView {
  connected: boolean;
  /** The first sync is complete: the app shows the account's players. */
  ready: boolean;
  sync: OnlineSyncView;
  accountId: string | null;
  /** The handles of the account's players, once `ready`. */
  players: string[];
  name: string | null;
  /** A sign-in was started and can still be finished in the browser. */
  pending: boolean;
  /** The website, e.g. `https://sparring.example`. */
  site: string;
}

export interface AccountView {
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  google: boolean;
  /** The linked Lichess username, lowercase. */
  lichess: string | null;
  players: string[];
  coachKey: CoachKeyView;
  /** This server can read the coach aloud with Google's voices. */
  naturalVoice: boolean;
}

/** The account's own OpenAI-compatible key, which lifts the coach's daily quota. */
export interface CoachKeyView {
  /** False when this server cannot store keys. */
  available: boolean;
  saved: SavedCoachKey | null;
}

export interface SavedCoachKey {
  hint: string;
  baseUrl: string;
  modelFast: string;
  modelDeep: string | null;
}

/** What to paste in the chess.com profile's Location field to prove the username. */
export interface ChesscomCode {
  code: string;
  expiresAt: string;
}
