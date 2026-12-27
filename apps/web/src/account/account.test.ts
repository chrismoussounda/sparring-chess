import type { AccountView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../players/api.js';
import {
  CLAIM_ERRORS,
  COACH_KEY_ERRORS,
  coachKeyError,
  deviceAfterRelease,
  deviceAfterSignOut,
  deviceForAccount,
  canLinkProviders,
  canSetPassword,
  canUnlink,
  EMAIL_ERRORS,
  EMAIL_LINK_ERRORS,
  errorKey,
  lichessLinkError,
  PASSWORD_ERRORS,
  linkedProviders,
  oauthNotice,
  parseAccountSearch,
  SIGN_IN_ERRORS,
  VERIFY_ERRORS,
} from './account.js';

const account = (players: string[]): AccountView => ({
  email: 'chris@example.com',
  emailVerified: true,
  hasPassword: true,
  google: false,
  lichess: null,
  players,
  coachKey: { available: true, saved: null },
  naturalVoice: false,
});

describe('deviceForAccount', () => {
  it("gives a browser without a player the account's first one, without a token", () => {
    expect(deviceForAccount(account(['mchris105', 'other']), null)).toEqual({
      username: 'mchris105',
      token: null,
    });
  });

  it('keeps the device it has, and has nothing to give without an account or players', () => {
    const device = { username: 'other', token: 'abc' };
    expect(deviceForAccount(account(['mchris105']), device)).toBe(device);
    expect(deviceForAccount(account([]), null)).toBeNull();
    expect(deviceForAccount(null, null)).toBeNull();
  });

  // The session can end elsewhere: it expires, a password reset or a deletion ends it.
  it('forgets a device that only had the session once there is no account', () => {
    expect(deviceForAccount(null, { username: 'mchris105', token: null })).toBeNull();
    const own = { username: 'other', token: 'abc' };
    expect(deviceForAccount(null, own)).toBe(own);
  });
});

describe('deviceAfterSignOut', () => {
  it('forgets a device that only had the session', () => {
    const own = { username: 'mchris105', token: 'abc' };
    expect(deviceAfterSignOut(own)).toBe(own);
    expect(deviceAfterSignOut({ username: 'mchris105', token: null })).toBeNull();
    expect(deviceAfterSignOut(null)).toBeNull();
  });

  // The account owns that player, so its device token can no longer act for it.
  it("forgets a device token for one of the account's players", () => {
    const owned = { username: 'MChris105', token: 'abc' };
    expect(deviceAfterSignOut(owned, ['mchris105'])).toBeNull();
    const other = { username: 'other', token: 'abc' };
    expect(deviceAfterSignOut(other, ['mchris105'])).toBe(other);
  });
});

describe('deviceAfterRelease', () => {
  it('moves a device without a token off the released player', () => {
    const device = { username: 'Ann', token: null };
    expect(deviceAfterRelease(device, 'ann', ['bob'])).toEqual({ username: 'bob', token: null });
    expect(deviceAfterRelease(device, 'ann', [])).toBeNull();
  });

  it('keeps a device with its own token, or on another player', () => {
    const owned = { username: 'ann', token: 'secret' };
    expect(deviceAfterRelease(owned, 'ann', [])).toBe(owned);
    const other = { username: 'bob', token: null };
    expect(deviceAfterRelease(other, 'ann', ['bob'])).toBe(other);
    expect(deviceAfterRelease(null, 'ann', [])).toBeNull();
  });
});

describe('canLinkProviders', () => {
  it('waits for the email to be verified, unless the account has none', () => {
    expect(canLinkProviders(account([]))).toBe(true);
    expect(canLinkProviders({ ...account([]), emailVerified: false })).toBe(false);
    expect(canLinkProviders({ ...account([]), email: null, emailVerified: false })).toBe(true);
  });
});

describe('canSetPassword', () => {
  it('needs an email to sign in with', () => {
    expect(canSetPassword(account([]))).toBe(true);
    expect(canSetPassword({ ...account([]), email: null })).toBe(false);
  });
});

describe('canUnlink', () => {
  it('keeps the last way to sign in', () => {
    const lichessOnly = { ...account([]), hasPassword: false, lichess: 'ann' };
    expect(canUnlink(lichessOnly, 'lichess')).toBe(false);
    expect(canUnlink({ ...lichessOnly, google: true }, 'lichess')).toBe(true);
    expect(canUnlink({ ...lichessOnly, google: true }, 'google')).toBe(true);
    expect(canUnlink({ ...account([]), google: true }, 'google')).toBe(true);
  });
});

describe('linkedProviders', () => {
  it('lists the providers the account can sign in with', () => {
    expect(linkedProviders(account([]))).toEqual([]);
    expect(linkedProviders({ ...account([]), google: true, lichess: 'ann' })).toEqual([
      'google',
      'lichess',
    ]);
  });
});

describe('coachKeyError', () => {
  it('names the reason the server gave, else falls back to the status', () => {
    const refused = (reason?: string) => new ApiError(422, reason ? { reason } : null);
    expect(coachKeyError(refused('no-credit'))).toBe('account.errors.keyNoCredit');
    expect(coachKeyError(refused('unknown-model'))).toBe('account.errors.keyModel');
    expect(coachKeyError(refused('private-address'))).toBe('account.errors.keyAddress');
    expect(coachKeyError(refused('refused'))).toBe('account.errors.keyRefused');
    expect(coachKeyError(refused())).toBe('account.errors.keyRefused');
    expect(coachKeyError(new ApiError(400))).toBe('account.errors.keyFormat');
    expect(coachKeyError(new TypeError('offline'))).toBe('account.errors.failed');
  });
});

describe('lichessLinkError', () => {
  it('words each link refusal like the link page, and anything else as an account error', () => {
    const refused = (body: unknown) => new ApiError(409, body);
    expect(lichessLinkError(refused({ error: 'taken', handle: 'magnus' }))).toEqual({
      key: 'link.taken',
      handle: 'magnus',
    });
    expect(lichessLinkError(refused({ error: 'conflict' })).key).toBe('link.conflict');
    expect(lichessLinkError(refused({ error: 'linked' })).key).toBe('link.linked');
    expect(lichessLinkError(refused(null))).toEqual({ key: 'account.errors.failed' });
    expect(lichessLinkError(new ApiError(429))).toEqual({ key: 'account.errors.busy' });
  });
});

describe('errorKey', () => {
  it('maps the status to its message, with rate limits and the rest as fallbacks', () => {
    expect(errorKey(new ApiError(401), SIGN_IN_ERRORS)).toBe('account.errors.wrongCredentials');
    expect(errorKey(new ApiError(409), CLAIM_ERRORS)).toBe('account.errors.notYet');
    expect(errorKey(new ApiError(410), CLAIM_ERRORS)).toBe('account.errors.codeExpired');
    expect(errorKey(new ApiError(502), CLAIM_ERRORS)).toBe('account.errors.chesscomBusy');
    expect(errorKey(new ApiError(429), SIGN_IN_ERRORS)).toBe('account.errors.busy');
    expect(errorKey(new ApiError(422), COACH_KEY_ERRORS)).toBe('account.errors.keyRefused');
    expect(errorKey(new ApiError(502), COACH_KEY_ERRORS)).toBe('account.errors.keyUnchecked');
    expect(errorKey(new ApiError(429), COACH_KEY_ERRORS)).toBe('account.errors.busy');
    expect(errorKey(new ApiError(403), PASSWORD_ERRORS)).toBe('account.errors.wrongPassword');
    expect(errorKey(new ApiError(409), EMAIL_ERRORS)).toBe('account.errors.emailInUse');
    expect(errorKey(new ApiError(428), EMAIL_ERRORS)).toBe('account.errors.signInAgain');
    expect(errorKey(new ApiError(502), EMAIL_ERRORS)).toBe('account.errors.emailNotSent');
    expect(errorKey(new ApiError(428), PASSWORD_ERRORS)).toBe('account.errors.signInAgain');
    expect(errorKey(new ApiError(400), EMAIL_LINK_ERRORS)).toBe('account.errors.linkExpired');
    expect(errorKey(new ApiError(409), EMAIL_LINK_ERRORS)).toBe('account.errors.emailInUse');
    expect(errorKey(new ApiError(401), VERIFY_ERRORS)).toBe('account.errors.verifySignIn');
    expect(errorKey(new TypeError('Failed to fetch'), SIGN_IN_ERRORS)).toBe(
      'account.errors.failed',
    );
  });
});

describe('provider callback', () => {
  it('keeps only what the callback sends', () => {
    expect(parseAccountSearch({ signedIn: 'google', linked: 'chess.com' })).toEqual({
      signedIn: 'google',
    });
    expect(parseAccountSearch({ provider: 'lichess', error: 'cancelled' })).toEqual({
      provider: 'lichess',
      error: 'cancelled',
    });
    expect(parseAccountSearch({ provider: 'google', error: 'unverified' })).toEqual({
      provider: 'google',
      error: 'unverified',
    });
    expect(parseAccountSearch({ confirmed: 'lichess', linked: 'x' })).toEqual({
      confirmed: 'lichess',
    });
    expect(parseAccountSearch({ provider: 'lichess', error: 'boom' })).toEqual({});
    expect(parseAccountSearch({ error: 'taken' })).toEqual({});
  });

  it('turns it into a notice, the error first', () => {
    expect(oauthNotice({ provider: 'lichess', error: 'taken', signedIn: 'google' })).toEqual({
      key: 'account.oauth.taken',
      provider: 'lichess',
      ok: false,
    });
    expect(oauthNotice({ linked: 'google' })).toEqual({
      key: 'account.oauth.linked',
      provider: 'google',
      ok: true,
    });
    expect(oauthNotice({ confirmed: 'lichess' })).toEqual({
      key: 'account.oauth.confirmed',
      provider: 'lichess',
      ok: true,
    });
    expect(oauthNotice({})).toBeNull();
  });
});
