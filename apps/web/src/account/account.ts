import type { AccountView } from '@sparring/shared';
import { ApiError, linkRefusal } from '../players/api.js';
import type { Device } from '../players/device.js';
import type { Provider } from './api.js';

/**
 * The device to keep once the account is known: a fresh browser takes the account's player, and
 * one that had only the session drops it when the session has ended.
 */
export function deviceForAccount(
  account: AccountView | null,
  device: Device | null,
): Device | null {
  if (!account) return deviceAfterSignOut(device);
  if (device || !account.players[0]) return device;
  return { username: account.players[0], token: null };
}

/**
 * Signed out, a device without a token can no longer act for its player, nor can a token for a
 * player the account (with these `players`) owns.
 */
export function deviceAfterSignOut(device: Device | null, players: string[] = []): Device | null {
  if (!device?.token) return null;
  const username = device.username.toLowerCase();
  return players.some((p) => p.toLowerCase() === username) ? null : device;
}

/**
 * Without a token the device acts for its player only through the account: once that player is
 * released, it moves on to another of the account's `players`, or to none.
 */
export function deviceAfterRelease(
  device: Device | null,
  released: string,
  players: string[],
): Device | null {
  if (!device || device.token || device.username.toLowerCase() !== released.toLowerCase())
    return device;
  return players[0] ? { username: players[0], token: null } : null;
}

/** Linking waits for a verified email: until then the address may be someone else's. */
export const canLinkProviders = (account: AccountView): boolean =>
  !account.email || account.emailVerified;

export const isLinked = (account: AccountView, provider: Provider): boolean =>
  provider === 'google' ? account.google : !!account.lichess;

export const linkedProviders = (account: AccountView): Provider[] =>
  (['google', 'lichess'] as const).filter((provider) => isLinked(account, provider));

/** The server keeps at least one way to sign in: a password or another provider. */
export const canUnlink = (account: AccountView, provider: Provider): boolean =>
  account.hasPassword || isLinked(account, provider === 'google' ? 'lichess' : 'google');

/** A password signs in only with the account's email. */
export const canSetPassword = (account: AccountView): boolean => !!account.email;

export type ErrorKeys = Partial<Record<number, string>>;

export const SIGN_IN_ERRORS: ErrorKeys = { 400: 'wrongCredentials', 401: 'wrongCredentials' };
export const SIGN_UP_ERRORS: ErrorKeys = { 400: 'invalidSignUp', 409: 'emailTaken' };
export const LINK_ERRORS: ErrorKeys = { 400: 'linkExpired' };
export const VERIFY_ERRORS: ErrorKeys = { ...LINK_ERRORS, 401: 'verifySignIn' };
export const CODE_ERRORS: ErrorKeys = {
  404: 'unknownPlayer',
  409: 'alreadyYours',
  429: 'chesscomBusy',
  502: 'chesscomBusy',
};
export const CLAIM_ERRORS: ErrorKeys = {
  ...CODE_ERRORS,
  409: 'notYet',
  410: 'codeExpired',
};
export const PASSWORD_ERRORS: ErrorKeys = {
  400: 'invalidPassword',
  403: 'wrongPassword',
  409: 'passwordConflict',
  428: 'signInAgain',
};
export const EMAIL_ERRORS: ErrorKeys = {
  400: 'invalidEmail',
  403: 'wrongPassword',
  409: 'emailInUse',
  428: 'signInAgain',
  502: 'emailNotSent',
};
export const EMAIL_LINK_ERRORS: ErrorKeys = { ...LINK_ERRORS, 409: 'emailInUse' };
export const COACH_KEY_ERRORS: ErrorKeys = {
  400: 'keyFormat',
  422: 'keyRefused',
  502: 'keyUnchecked',
};

const COACH_KEY_REASONS: Record<string, string> = {
  'no-credit': 'keyNoCredit',
  'unknown-model': 'keyModel',
  'private-address': 'keyAddress',
};

export function coachKeyError(error: unknown): string {
  const reason = error instanceof ApiError && (error.body as { reason?: unknown } | null)?.reason;
  const key = typeof reason === 'string' ? COACH_KEY_REASONS[reason] : undefined;
  return key ? `account.errors.${key}` : errorKey(error, COACH_KEY_ERRORS);
}

export const SIGN_IN_AGAIN = 'account.errors.signInAgain';

/** The `account.errors` key to show for a failed request. */
export function errorKey(error: unknown, keys: ErrorKeys): string {
  const status = error instanceof ApiError ? error.status : 0;
  return `account.errors.${keys[status] ?? (status === 429 ? 'busy' : 'failed')}`;
}

/** The Lichess link refusal (409) in the link page's words, else the account fallback. */
export function lichessLinkError(error: unknown): { key: string; handle?: string } {
  const refused = linkRefusal(error);
  return refused
    ? { key: `link.${refused.error}`, handle: refused.handle }
    : { key: errorKey(error, {}) };
}

const OAUTH_ERRORS = ['expired', 'cancelled', 'failed', 'taken', 'unverified'] as const;
export const PROVIDER_NAMES: Record<Provider, string> = { google: 'Google', lichess: 'Lichess' };
const PROVIDERS: readonly string[] = Object.keys(PROVIDER_NAMES);

export interface AccountSearch {
  signedIn?: Provider;
  linked?: Provider;
  confirmed?: Provider;
  provider?: Provider;
  error?: (typeof OAUTH_ERRORS)[number];
}

const isProvider = (value: unknown): value is Provider =>
  typeof value === 'string' && PROVIDERS.includes(value);

/** What the provider callback sent back to `/account`; anything else is dropped. */
export function parseAccountSearch(search: Record<string, unknown>): AccountSearch {
  const error = OAUTH_ERRORS.find((e) => e === search.error);
  return {
    ...(isProvider(search.signedIn) && { signedIn: search.signedIn }),
    ...(isProvider(search.linked) && { linked: search.linked }),
    ...(isProvider(search.confirmed) && { confirmed: search.confirmed }),
    ...(isProvider(search.provider) && error && { provider: search.provider, error }),
  };
}

export interface OAuthNotice {
  key: string;
  provider: Provider;
  ok: boolean;
}

export function oauthNotice(search: AccountSearch): OAuthNotice | null {
  if (search.provider && search.error) {
    return { key: `account.oauth.${search.error}`, provider: search.provider, ok: false };
  }
  if (search.signedIn)
    return { key: 'account.oauth.signedIn', provider: search.signedIn, ok: true };
  if (search.linked) return { key: 'account.oauth.linked', provider: search.linked, ok: true };
  if (search.confirmed)
    return { key: 'account.oauth.confirmed', provider: search.confirmed, ok: true };
  return null;
}
