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
  email: string | null;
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
