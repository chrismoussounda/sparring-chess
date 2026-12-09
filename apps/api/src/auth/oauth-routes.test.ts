import type { AccountView } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE } from './sessions.js';
import { cookieOf, post, setup, signUp, tokenIn, WEB, type App } from './testing.js';

const withCookie = (cookie?: string) => (cookie ? { cookies: { [SESSION_COOKIE]: cookie } } : {});

async function start(app: App, cookie?: string) {
  const response = await app.inject({ url: '/account/lichess/start', ...withCookie(cookie) });
  expect(response.statusCode).toBe(302);
  const to = new URL(response.headers.location!);
  return { to, state: to.searchParams.get('state')!, cookie: cookieOf(response) ?? cookie };
}

// The provider sends the browser back from its own site.
const callback = (app: App, query: Record<string, string>, cookie?: string) =>
  app.inject({
    url: `/account/lichess/callback?${new URLSearchParams(query)}`,
    headers: { 'sec-fetch-site': 'cross-site' },
    ...withCookie(cookie),
  });

const landing = (response: { headers: Record<string, unknown> }) => {
  const url = new URL(String(response.headers.location));
  expect(url.origin + url.pathname).toBe(`${WEB}/account`);
  return Object.fromEntries(url.searchParams);
};

const me = async (app: App, cookie?: string) =>
  (await app.inject({ url: '/account', ...withCookie(cookie) })).json<AccountView>();

describe('sign in with a provider', () => {
  it('signs in through the provider with the state it was sent', async () => {
    const { app, identities } = await setup();
    identities.set('code-1', { subject: 'annlichess', email: null });
    const { to, state, cookie } = await start(app);
    expect(to.origin).toBe('https://provider.test');
    expect(to.searchParams.get('redirect_uri')).toBe(`${WEB}/api/account/lichess/callback`);

    const back = await callback(app, { state, code: 'code-1' }, cookie);
    expect(landing(back)).toEqual({ signedIn: 'lichess' });
    const session = cookieOf(back)!;
    expect(session).not.toBe(cookie);
    expect((await me(app, session)).lichess).toBe('annlichess');

    const again = await start(app);
    const second = await callback(app, { state: again.state, code: 'code-1' }, again.cookie);
    expect(await me(app, cookieOf(second))).toEqual(await me(app, session));
  });

  it('refuses a callback it did not start, or one used already', async () => {
    const { app, identities } = await setup();
    identities.set('code-1', { subject: 'annlichess', email: null });
    const { state, cookie } = await start(app);
    expect(landing(await callback(app, { state: 'forged', code: 'code-1' }, cookie))).toEqual({
      provider: 'lichess',
      error: 'expired',
    });
    expect(landing(await callback(app, { state, code: 'code-1' }))).toMatchObject({
      error: 'expired',
    });

    const fresh = await start(app);
    expect(
      landing(await callback(app, { state: fresh.state, code: 'code-1' }, fresh.cookie)),
    ).toEqual({ signedIn: 'lichess' });
    const replay = await callback(app, { state: fresh.state, code: 'code-1' }, fresh.cookie);
    expect(landing(replay)).toMatchObject({ error: 'expired' });
  });

  it('tells a cancelled sign-in from a failed one', async () => {
    const { app } = await setup();
    const denied = await start(app);
    const cancelled = await callback(
      app,
      { state: denied.state, error: 'access_denied' },
      denied.cookie,
    );
    expect(landing(cancelled)).toEqual({ provider: 'lichess', error: 'cancelled' });
    const unknown = await start(app);
    const failed = await callback(app, { state: unknown.state, code: 'nope' }, unknown.cookie);
    expect(landing(failed)).toEqual({ provider: 'lichess', error: 'failed' });
    const after = await app.inject({ url: '/account', ...withCookie(cookieOf(failed)) });
    expect(after.statusCode).toBe(401);
  });

  it('links the provider to the signed-in account, unless another account has it', async () => {
    const { app, identities, mails } = await setup();
    identities.set('ann', { subject: 'annlichess', email: null });
    identities.set('bob', { subject: 'boblichess', email: null });
    const bob = await start(app);
    await callback(app, { state: bob.state, code: 'bob' }, bob.cookie);

    const { cookie } = await signUp(app);
    await post(app, '/account/verify', { token: tokenIn(mails[0]!) }, cookie);
    const link = await start(app, cookie);
    expect(landing(await callback(app, { state: link.state, code: 'ann' }, link.cookie))).toEqual({
      linked: 'lichess',
    });
    expect((await me(app, cookie)).lichess).toBe('annlichess');

    const taken = await start(app, cookie);
    expect(landing(await callback(app, { state: taken.state, code: 'bob' }, taken.cookie))).toEqual(
      { provider: 'lichess', error: 'taken' },
    );
    expect((await me(app, cookie)).lichess).toBe('annlichess');
  });

  // Anyone can sign up with someone else's email: a provider linked before the address is proven
  // would stay a way back in after its owner resets the password.
  it('links a provider only once the email is verified', async () => {
    const { app, identities, mails } = await setup();
    identities.set('eve', { subject: 'evelichess', email: null });
    const { cookie } = await signUp(app);
    const early = await start(app, cookie);
    expect(landing(await callback(app, { state: early.state, code: 'eve' }, early.cookie))).toEqual(
      { provider: 'lichess', error: 'unverified' },
    );
    expect((await me(app, cookie)).lichess).toBeNull();

    await post(app, '/account/verify', { token: tokenIn(mails[0]!) }, cookie);
    const later = await start(app, cookie);
    expect(landing(await callback(app, { state: later.state, code: 'eve' }, later.cookie))).toEqual(
      { linked: 'lichess' },
    );
  });

  it('lets an account without a password prove itself again with its own provider', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      const { app, identities } = await setup();
      identities.set('lone', { subject: 'lonelichess', email: null });
      identities.set('eve', { subject: 'evelichess', email: null });
      const lone = await start(app);
      const back = await callback(app, { state: lone.state, code: 'lone' }, lone.cookie);
      const session = cookieOf(back)!;
      const addEmail = () =>
        app.inject({
          method: 'PUT',
          url: '/account/email',
          payload: { email: 'lone@example.com', language: 'en' },
          ...withCookie(session),
        });
      vi.setSystemTime(Date.now() + 11 * 60_000);
      expect((await addEmail()).statusCode).toBe(428);

      const other = await start(app, session);
      expect(
        landing(await callback(app, { state: other.state, code: 'eve' }, other.cookie)),
      ).toEqual({ provider: 'lichess', error: 'taken' });
      expect((await addEmail()).statusCode).toBe(428);

      const again = await start(app, session);
      expect(
        landing(await callback(app, { state: again.state, code: 'lone' }, again.cookie)),
      ).toEqual({ confirmed: 'lichess' });
      expect((await addEmail()).statusCode).toBe(202);
    } finally {
      vi.useRealTimers();
    }
  });

  it('unlinks a provider, but never the last way to sign in', async () => {
    const { app, identities, mails } = await setup();
    identities.set('lone', { subject: 'lonelichess', email: null });
    const lone = await start(app);
    const session = cookieOf(await callback(app, { state: lone.state, code: 'lone' }, lone.cookie));
    const unlink = (cookie?: string) =>
      app.inject({ method: 'DELETE', url: '/account/lichess', ...withCookie(cookie) });
    expect((await unlink(session)).statusCode).toBe(409);
    expect((await me(app, session)).lichess).toBe('lonelichess');
    expect((await unlink()).statusCode).toBe(401);

    identities.set('ann', { subject: 'annlichess', email: null });
    const { cookie } = await signUp(app);
    await post(app, '/account/verify', { token: tokenIn(mails[0]!) }, cookie);
    const link = await start(app, cookie);
    await callback(app, { state: link.state, code: 'ann' }, link.cookie);
    expect((await unlink(cookie)).statusCode).toBe(204);
    expect((await me(app, cookie)).lichess).toBeNull();
    expect((await unlink(cookie)).statusCode).toBe(204);
    const google = await app.inject({
      method: 'DELETE',
      url: '/account/google',
      ...withCookie(cookie),
    });
    expect(google.statusCode).toBe(204);
  });

  it('lists the providers it can sign in with', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/account/providers' })).json()).toEqual(['lichess']);
  });
});
