export interface AccountView {
  email: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  google: boolean;
  lichess: boolean;
  /** The chess.com usernames this account owns. */
  players: string[];
}
