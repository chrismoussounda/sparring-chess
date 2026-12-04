export interface AccountView {
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  google: boolean;
  /** The linked Lichess username, lowercase. */
  lichess: string | null;
  /** The chess.com usernames this account owns. */
  players: string[];
}

/** What to paste in the chess.com profile's Location field to prove the username. */
export interface ChesscomCode {
  code: string;
  expiresAt: string;
}
