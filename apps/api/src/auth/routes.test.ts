import type { AccountView } from '@sparring/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE } from './sessions.js';
import { cookieOf, post, setup, signUp, tokenIn, WEB } from './testing.js';

describe('account routes', () => {
  it('signs up, signs in with an httpOnly cookie and sends the verification mail', async () => {
    const { app, mails } = await setup();
    const { response, cookie } = await signUp(app);
    expect(response.statusCode).toBe(201);
    expect(response.json<AccountView>()).toEqual({
      email: 'ann@example.com',
      emailVerified: false,
      hasPassword: true,
      google: false,
      lichess: null,
      players: [],
      coachKey: { available: true, saved: null },
      naturalVoice: false,
    });
    const set = response.cookies.find((c) => c.name === SESSION_COOKIE)!;
    expect(set).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/' });
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      to: 'ann@example.com',
      subject: expect.stringContaining('Confirmez'),
    });

    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().email).toBe('ann@example.com');
    expect(
      (await post(app, '/account/signup', { email: 'ann@example.com', password: 'other pass' }))
        .statusCode,
    ).toBe(409);
    expect(
      (await post(app, '/account/signup', { email: 'nope', password: 'short' })).statusCode,
    ).toBe(400);
  });

  it('verifies the email once with the link token', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    const token = tokenIn(mails[0]!);
    expect((await post(app, '/account/verify', { token }, cookie)).statusCode).toBe(204);
    expect((await post(app, '/account/verify', { token }, cookie)).statusCode).toBe(400);
    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().emailVerified).toBe(true);
    expect((await post(app, '/account/verify/resend', {}, cookie)).statusCode).toBe(204);
    expect(mails).toHaveLength(1);
  });

  it('keeps a link token sent to the wrong form', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    const token = tokenIn(mails[0]!);
    const wrong = await post(app, '/account/reset', { token, password: 'new horse pass' });
    expect(wrong.statusCode).toBe(400);
    expect((await post(app, '/account/verify', { token }, cookie)).statusCode).toBe(204);
  });

  it('verifies only from the session of the account the link was sent for', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    const token = tokenIn(mails[0]!);
    const other = await signUp(app, 'eve@example.com');
    expect((await post(app, '/account/verify', { token })).statusCode).toBe(401);
    expect((await post(app, '/account/verify', { token }, other.cookie)).statusCode).toBe(400);
    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().emailVerified).toBe(false);
    expect((await post(app, '/account/verify', { token }, cookie)).statusCode).toBe(204);
  });

  it('sends the verification mail again on request, only to a signed-in account', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    expect((await post(app, '/account/verify/resend', {})).statusCode).toBe(401);
    expect((await post(app, '/account/verify/resend', { language: 'en' }, cookie)).statusCode).toBe(
      202,
    );
    expect(mails[1]!.subject).toBe('Confirm your Sparring email');
  });

  it('signs out, then signs in again with a new session id', async () => {
    const { app } = await setup();
    const { cookie } = await signUp(app);
    expect((await post(app, '/account/signout', {}, cookie)).statusCode).toBe(204);
    expect(
      (await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } })).statusCode,
    ).toBe(401);

    const wrong = await post(app, '/account/signin', {
      email: 'ann@example.com',
      password: 'wrong horse',
    });
    expect(wrong.statusCode).toBe(401);
    const unknown = await post(app, '/account/signin', {
      email: 'bob@example.com',
      password: 'correct horse',
    });
    expect(unknown.json()).toEqual(wrong.json());

    const signedIn = await post(app, '/account/signin', {
      email: 'ANN@example.com',
      password: 'correct horse',
    });
    expect(signedIn.statusCode).toBe(200);
    const fresh = cookieOf(signedIn)!;
    expect(fresh).not.toBe(cookie);
    expect(
      (await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: fresh } })).statusCode,
    ).toBe(200);
  });

  it('resets the password by mail, answering the same whether the email exists or not', async () => {
    const { app, mails } = await setup();
    await signUp(app);
    const unknown = await post(app, '/account/reset/request', { email: 'bob@example.com' });
    expect(unknown.statusCode).toBe(202);
    expect(mails).toHaveLength(1);
    const known = await post(app, '/account/reset/request', { email: 'ann@example.com' });
    expect(known.json()).toEqual(unknown.json());
    const reset = mails[1]!;
    expect(reset.subject).toBe('Reset your Sparring password');

    const token = tokenIn(reset);
    const other = (
      await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' })
    ).cookies.find((c) => c.name === SESSION_COOKIE)!.value;
    expect((await post(app, '/account/reset', { token, password: 'short' })).statusCode).toBe(400);
    const done = await post(app, '/account/reset', { token, password: 'new horse pass' });
    expect(done.statusCode).toBe(204);
    const me = await app.inject({
      url: '/account',
      cookies: { [SESSION_COOKIE]: cookieOf(done)! },
    });
    expect(me.json<AccountView>().emailVerified).toBe(true);
    expect(
      (await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: other } })).statusCode,
    ).toBe(401);
    expect((await post(app, '/account/reset', { token, password: 'other horse' })).statusCode).toBe(
      400,
    );
    expect(
      (await post(app, '/account/signin', { email: 'ann@example.com', password: 'new horse pass' }))
        .statusCode,
    ).toBe(200);
    expect(
      (await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' }))
        .statusCode,
    ).toBe(401);
  });

  it('changes the password with the current one and signs the other sessions out', async () => {
    const { app } = await setup();
    const { cookie } = await signUp(app);
    const other = cookieOf(
      await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' }),
    )!;
    const change = (payload: object, session?: string) =>
      app.inject({
        method: 'PUT',
        url: '/account/password',
        payload,
        cookies: session ? { [SESSION_COOKIE]: session } : {},
      });
    expect(
      (await change({ current: 'correct horse', password: 'new horse pass' })).statusCode,
    ).toBe(401);
    expect((await change({ password: 'new horse pass' }, cookie)).statusCode).toBe(403);
    expect(
      (await change({ current: 'wrong horse', password: 'new horse pass' }, cookie)).statusCode,
    ).toBe(403);
    expect((await change({ current: 'correct horse', password: 'short' }, cookie)).statusCode).toBe(
      400,
    );

    const done = await change({ current: 'correct horse', password: 'new horse pass' }, cookie);
    expect(done.statusCode).toBe(204);
    const me = await app.inject({
      url: '/account',
      cookies: { [SESSION_COOKIE]: cookieOf(done)! },
    });
    expect(me.statusCode).toBe(200);
    expect(
      (await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: other } })).statusCode,
    ).toBe(401);
    expect(
      (await post(app, '/account/signin', { email: 'ann@example.com', password: 'new horse pass' }))
        .statusCode,
    ).toBe(200);
    expect(
      (await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' }))
        .statusCode,
    ).toBe(401);
  });

  it('adds a password to an account that signs in with a provider only', async () => {
    const { app, accounts } = await setup();
    const { cookie } = await signUp(app);
    accounts.accounts[0]!.passwordHash = null;
    const add = (session: string) =>
      app.inject({
        method: 'PUT',
        url: '/account/password',
        payload: { password: 'first horse pass' },
        cookies: { [SESSION_COOKIE]: session },
      });
    const done = await add(cookie);
    expect(done.statusCode).toBe(204);
    expect(accounts.accounts[0]!.passwordHash).toBe('hash:first horse pass');
    expect((await add(cookieOf(done)!)).statusCode).toBe(403);

    accounts.accounts[0]!.email = null;
    accounts.accounts[0]!.passwordHash = null;
    expect((await add(cookieOf(done)!)).statusCode).toBe(409);
  });

  it('moves the account to a new email once its link is opened, telling the old one', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    const oldReset = tokenIn(mails[1]!);
    const change = (payload: object, session?: string) =>
      app.inject({
        method: 'PUT',
        url: '/account/email',
        payload,
        cookies: session ? { [SESSION_COOKIE]: session } : {},
      });
    const ask = { email: 'Ann@New.example', current: 'correct horse', language: 'en' };
    expect((await change(ask)).statusCode).toBe(401);
    expect((await change({ ...ask, current: 'wrong horse' }, cookie)).statusCode).toBe(403);
    expect((await change({ ...ask, email: 'nope' }, cookie)).statusCode).toBe(400);
    expect((await change({ ...ask, email: 'ANN@example.com' }, cookie)).statusCode).toBe(409);
    await signUp(app, 'bob@example.com');
    expect((await change({ ...ask, email: 'bob@example.com' }, cookie)).statusCode).toBe(409);

    expect((await change(ask, cookie)).statusCode).toBe(202);
    const [link, notice] = mails.slice(-2);
    expect(link).toMatchObject({
      to: 'ann@new.example',
      subject: 'Confirm your new Sparring email',
    });
    expect(notice).toMatchObject({ to: 'ann@example.com' });
    expect(notice!.text).toContain('ann@new.example');
    const me = () => app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect((await me()).json<AccountView>().email).toBe('ann@example.com');

    const token = tokenIn(link!);
    expect((await post(app, '/account/email/confirm', { token })).statusCode).toBe(204);
    expect((await me()).json<AccountView>()).toMatchObject({
      email: 'ann@new.example',
      emailVerified: true,
    });
    expect((await post(app, '/account/email/confirm', { token })).statusCode).toBe(400);
    expect(
      (await post(app, '/account/reset', { token: oldReset, password: 'stolen horse' })).statusCode,
    ).toBe(400);
    expect(
      (await post(app, '/account/signin', { email: 'ann@new.example', password: 'correct horse' }))
        .statusCode,
    ).toBe(200);
  });

  it('voids a pending email change once the password is changed or reset', async () => {
    const { app, mails } = await setup();
    const { cookie } = await signUp(app);
    const put = (url: string, payload: object, session: string) =>
      app.inject({ method: 'PUT', url, payload, cookies: { [SESSION_COOKIE]: session } });
    const ask = { email: 'thief@example.com', current: 'correct horse', language: 'en' };
    expect((await put('/account/email', ask, cookie)).statusCode).toBe(202);
    const stolen = tokenIn(mails.at(-2)!);
    const changed = await put(
      '/account/password',
      { current: 'correct horse', password: 'fresh horse pass' },
      cookie,
    );
    expect(changed.statusCode).toBe(204);
    expect((await post(app, '/account/email/confirm', { token: stolen })).statusCode).toBe(400);

    const session = cookieOf(changed)!;
    expect(
      (await put('/account/email', { ...ask, current: 'fresh horse pass' }, session)).statusCode,
    ).toBe(202);
    const again = tokenIn(mails.at(-2)!);
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    const reset = await post(app, '/account/reset', {
      token: tokenIn(mails.at(-1)!),
      password: 'reset horse pass',
    });
    expect(reset.statusCode).toBe(204);
    expect((await post(app, '/account/email/confirm', { token: again })).statusCode).toBe(400);
  });

  it('says so when the link to the new address could not be sent', async () => {
    const { app, mails, bounced } = await setup();
    const { cookie } = await signUp(app);
    bounced.add('new@example.com');
    const sent = mails.length;
    const response = await app.inject({
      method: 'PUT',
      url: '/account/email',
      payload: { email: 'new@example.com', current: 'correct horse', language: 'en' },
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(response.statusCode).toBe(502);
    expect(mails).toHaveLength(sent);
  });

  describe('without a password', () => {
    afterEach(() => vi.useRealTimers());

    it('changes the email or adds a password only soon after signing in', async () => {
      const { app, accounts } = await setup();
      const { cookie } = await signUp(app);
      Object.assign(accounts.accounts[0]!, { passwordHash: null, lichessId: 'ann' });
      const put = (url: string, payload: object) =>
        app.inject({ method: 'PUT', url, payload, cookies: { [SESSION_COOKIE]: cookie } });
      const email = { email: 'new@example.com', language: 'en' };
      const password = { password: 'first horse pass' };
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 11 * 60_000 });
      expect((await put('/account/email', email)).statusCode).toBe(428);
      expect((await put('/account/password', password)).statusCode).toBe(428);
      expect(accounts.accounts[0]!.passwordHash).toBeNull();

      vi.setSystemTime(Date.now() - 2 * 60_000);
      expect((await put('/account/email', email)).statusCode).toBe(202);
    });
  });

  it('adds an email to an account without one, and refuses one taken meanwhile', async () => {
    const { app, accounts, mails } = await setup();
    const { cookie } = await signUp(app);
    Object.assign(accounts.accounts[0]!, { email: null, passwordHash: null, lichessId: 'ann' });
    const ask = (email: string) =>
      app.inject({
        method: 'PUT',
        url: '/account/email',
        payload: { email, language: 'fr' },
        cookies: { [SESSION_COOKIE]: cookie },
      });
    expect((await ask('ann@example.com')).statusCode).toBe(202);
    expect(mails.at(-1)).toMatchObject({
      to: 'ann@example.com',
      subject: 'Confirmez votre nouvelle adresse sur Sparring',
    });
    const token = tokenIn(mails.at(-1)!);
    await signUp(app, 'ann@example.com');
    expect((await post(app, '/account/email/confirm', { token })).statusCode).toBe(409);
  });

  it('drops what an unverified account linked when the inbox resets its password', async () => {
    const { app, accounts, mails } = await setup();
    await signUp(app);
    Object.assign(accounts.accounts[0]!, {
      lichessId: 'eve',
      coachKey: 'sealed',
      coachKeyHint: 'WXYZ',
    });
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    const done = await post(app, '/account/reset', {
      token: tokenIn(mails[1]!),
      password: 'new horse pass',
    });
    expect(done.statusCode).toBe(204);
    expect(accounts.accounts[0]).toMatchObject({
      lichessId: null,
      coachKey: null,
      coachKeyHint: null,
    });

    accounts.accounts[0]!.lichessId = 'ann';
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    await post(app, '/account/reset', { token: tokenIn(mails[2]!), password: 'third horse pass' });
    expect(accounts.accounts[0]!.lichessId).toBe('ann');
  });

  it('voids the other reset links once one is used', async () => {
    const { app, mails } = await setup();
    await signUp(app);
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    await post(app, '/account/reset/request', { email: 'ann@example.com' });
    const [first, second] = [tokenIn(mails[1]!), tokenIn(mails[2]!)];
    expect(
      (await post(app, '/account/reset', { token: second, password: 'new horse pass' })).statusCode,
    ).toBe(204);
    expect(
      (await post(app, '/account/reset', { token: first, password: 'other horse' })).statusCode,
    ).toBe(400);
  });

  it('signs the account out of its other sessions when it is deleted', async () => {
    const { app } = await setup();
    const { cookie } = await signUp(app);
    const other = cookieOf(
      await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' }),
    )!;
    await app.inject({ method: 'DELETE', url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    const late = await app.inject({
      method: 'PUT',
      url: '/account/coach-key',
      payload: { key: 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz-WXYZ' },
      cookies: { [SESSION_COOKIE]: other },
    });
    expect(late.statusCode).toBe(401);
  });

  it('refuses a cross-site change made with the session cookie', async () => {
    const { app } = await setup();
    const { cookie } = await signUp(app);
    const forged = await post(app, '/account/signout', {}, cookie, {
      origin: 'https://evil.example',
    });
    expect(forged.statusCode).toBe(403);
    const sameSite = await post(app, '/account/signout', {}, cookie, { origin: WEB });
    expect(sameSite.statusCode).toBe(204);
  });

  it('deletes the account and hands its players back to their device tokens', async () => {
    const { app, players, accounts } = await setup();
    const created = await post(app, '/players', { username: 'bob' });
    const token = created.json<{ token: string }>().token;
    const { cookie } = await signUp(app);
    accounts.owners.set(players.rows[0]!.id, accounts.accounts[0]!.id);
    const canEdit = async () =>
      (
        await app.inject({ url: '/players/bob', headers: { authorization: `Bearer ${token}` } })
      ).json<{ canEdit: boolean }>().canEdit;
    expect(await canEdit()).toBe(false);

    expect((await app.inject({ method: 'DELETE', url: '/account' })).statusCode).toBe(401);
    const deleted = await app.inject({
      method: 'DELETE',
      url: '/account',
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(deleted.statusCode).toBe(204);
    expect(accounts.accounts).toHaveLength(0);
    expect(
      (await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } })).statusCode,
    ).toBe(401);
    expect(await canEdit()).toBe(true);
    expect(
      (await post(app, '/account/signin', { email: 'ann@example.com', password: 'correct horse' }))
        .statusCode,
    ).toBe(401);
  });
});
