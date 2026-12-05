import { Coach, MemoryStore, UNLIMITED_QUOTA, type CoachModel } from '@sparring/coach';
import type { Account } from '@sparring/db';
import type { AccountView, CoachKeyView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { coachFor, openCoachKey, ownCoach, sealCoachKey } from './coachKey.js';
import { SESSION_COOKIE } from './sessions.js';
import { COACH_SECRET, setup, signUp, type App } from './testing.js';

const KEY = 'sk-ant-api03-abcdefghijklmnopqrstuvwxyz-WXYZ';

const put = (app: App, payload: object, cookie?: string) =>
  app.inject({
    method: 'PUT',
    url: '/account/coach-key',
    payload,
    ...(cookie && { cookies: { [SESSION_COOKIE]: cookie } }),
  });

const me = async (app: App, cookie: string) =>
  (
    await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } })
  ).json<AccountView>();

describe('sealed coach keys', () => {
  it('open only with the same secret and account', () => {
    const sealed = sealCoachKey(KEY, COACH_SECRET, 'a1');
    expect(sealed).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(sealed).not.toContain('abcdefghij');
    expect(sealCoachKey(KEY, COACH_SECRET, 'a1')).not.toBe(sealed);
    expect(openCoachKey(sealed, COACH_SECRET, 'a1')).toBe(KEY);
    expect(openCoachKey(sealed, COACH_SECRET, 'a2')).toBeNull();
    expect(openCoachKey(sealed, Buffer.alloc(32, 8), 'a1')).toBeNull();
    const [version, iv, tag, data] = sealed.split('.');
    const flipped = `${data!.slice(0, -2)}${data!.endsWith('AA') ? 'BB' : 'AA'}`;
    expect(openCoachKey([version, iv, tag, flipped].join('.'), COACH_SECRET, 'a1')).toBeNull();
    expect(openCoachKey('v2.x.y.z', COACH_SECRET, 'a1')).toBeNull();
  });
});

describe('PUT and DELETE /account/coach-key', () => {
  it('saves a key Anthropic accepts, shows only its hint, and removes it', async () => {
    const { app, accounts } = await setup();
    const { cookie } = await signUp(app);
    expect((await me(app, cookie)).coachKey).toEqual({ available: true, hint: null });

    const saved = await put(app, { key: ` ${KEY} ` }, cookie);
    expect(saved.statusCode).toBe(200);
    expect(saved.json<CoachKeyView>()).toEqual({ available: true, hint: 'WXYZ' });
    expect((await me(app, cookie)).coachKey).toEqual({ available: true, hint: 'WXYZ' });
    const account = accounts.accounts[0]!;
    expect(account.coachKey).not.toContain(KEY);
    expect(openCoachKey(account.coachKey!, COACH_SECRET, account.id)).toBe(KEY);

    const removed = await app.inject({
      method: 'DELETE',
      url: '/account/coach-key',
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(removed.statusCode).toBe(204);
    expect(account).toMatchObject({ coachKey: null, coachKeyHint: null });
    expect((await me(app, cookie)).coachKey.hint).toBeNull();
  });

  it('refuses visitors, other text, and keys Anthropic refuses or cannot check', async () => {
    const { app, accounts, keyChecks } = await setup();
    expect((await put(app, { key: KEY })).statusCode).toBe(401);
    expect((await app.inject({ method: 'DELETE', url: '/account/coach-key' })).statusCode).toBe(
      401,
    );
    const { cookie } = await signUp(app);
    expect((await put(app, { key: 'sk-proj-123456789012345678901234' }, cookie)).statusCode).toBe(
      400,
    );
    expect((await put(app, {}, cookie)).statusCode).toBe(400);
    keyChecks.set(KEY, 'refused');
    expect((await put(app, { key: KEY }, cookie)).statusCode).toBe(422);
    keyChecks.set(KEY, 'unreachable');
    expect((await put(app, { key: KEY }, cookie)).statusCode).toBe(502);
    expect(accounts.accounts[0]!.coachKey).toBeNull();
  });

  it('is off without an encryption key', async () => {
    const { app } = await setup({ coachKeys: false });
    const { cookie } = await signUp(app);
    expect((await me(app, cookie)).coachKey).toEqual({ available: false, hint: null });
    expect((await put(app, { key: KEY }, cookie)).statusCode).toBe(503);
  });
});

describe('ownCoach', () => {
  const model: CoachModel = {
    complete: async () => ({ text: '', inputTokens: 0, outputTokens: 0, refused: false }),
  };
  const shared = new Coach({
    model: null,
    budget: UNLIMITED_QUOTA,
    cache: new MemoryStore(),
    models: { fast: 'f', deep: 'd' },
  });
  const log = Fastify().log;

  it('builds a coach on the saved key, and nothing without one', async () => {
    const keys: string[] = [];
    const sealed = sealCoachKey(KEY, COACH_SECRET, 'a1');
    const rows: Record<string, { coachKey: string | null }> = {
      a1: { coachKey: sealed },
      a2: { coachKey: null },
      a3: { coachKey: 'v1.bad' },
    };
    const accounts = { byId: async (id: string) => (rows[id] ?? null) as Account | null };
    const own = ownCoach({
      accounts,
      secret: COACH_SECRET,
      coach: shared,
      model: (key) => (keys.push(key), model),
      log,
    });
    expect((await own('a1'))?.llmEnabled).toBe(true);
    expect(keys).toEqual([KEY]);
    expect(await own('a2')).toBeNull();
    expect(await own('a3')).toBeNull();
    expect(await own('a4')).toBeNull();

    const signedIn = await coachFor({ account: { id: 'a1' } as never }, shared, own);
    expect(signedIn.own).toBe(true);
    expect(signedIn.service).not.toBe(shared);
    expect(await coachFor({ account: { id: 'a2' } as never }, shared, own)).toEqual({
      service: shared,
      own: false,
    });
    expect(await coachFor({ account: null }, shared, own)).toEqual({ service: shared, own: false });
  });
});
