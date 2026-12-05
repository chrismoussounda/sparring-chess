export interface AccountView {
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  google: boolean;
  /** The linked Lichess username, lowercase. */
  lichess: string | null;
  /** The chess.com usernames this account owns. */
  players: string[];
  coachKey: CoachKeyView;
}

/** The account's own Anthropic key, which lifts the coach's daily quota. */
export interface CoachKeyView {
  /** False when this server cannot store keys. */
  available: boolean;
  /** The saved key's last four characters; null without a key. */
  hint: string | null;
}

/** What to paste in the chess.com profile's Location field to prove the username. */
export interface ChesscomCode {
  code: string;
  expiresAt: string;
}
