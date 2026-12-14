import {
  Coach,
  MemoryStore,
  UNLIMITED_QUOTA,
  type CoachModel,
  type OpenAICompatibleOptions,
} from '@sparring/coach';
import type { Account } from '@sparring/db';
import type { AccountView, CoachKeyView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { coachFor, openCoachKey, ownCoach, sealCoachKey } from './coachKey.js';
import { SESSION_COOKIE } from './sessions.js';
import { COACH_SECRET, setup, signUp, type App } from './testing.js';

const KEY = 'gsk-abcdefghijklmnopqrstuvwxyz-WXYZ';
const BODY = { baseUrl: 'https://api.groq.com/openai/v1', key: KEY, modelFast: 'llama-fast' };
const SAVED = {
  hint: 'WXYZ',
  baseUrl: 'https://api.groq.com/openai/v1',
  modelFast: 'llama-fast',
  modelDeep: null,
};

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
  it('saves a key the server accepts, shows only its hint, and removes it', async () => {
    const { app, accounts } = await setup();
    const { cookie } = await signUp(app);
    expect((await me(app, cookie)).coachKey).toEqual({ available: true, saved: null });

    const saved = await put(app, { ...BODY, key: ` ${KEY} `, modelDeep: '' }, cookie);
    expect(saved.statusCode).toBe(200);
    expect(saved.json<CoachKeyView>()).toEqual({ available: true, saved: SAVED });
    expect((await me(app, cookie)).coachKey).toEqual({ available: true, saved: SAVED });
    const account = accounts.accounts[0]!;
    expect(account.coachKey).not.toContain(KEY);
    expect(openCoachKey(account.coachKey!, COACH_SECRET, account.id)).toBe(KEY);

    const removed = await app.inject({
      method: 'DELETE',
      url: '/account/coach-key',
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(removed.statusCode).toBe(204);
    expect(account).toMatchObject({ coachKey: null, coachBaseUrl: null, coachModelFast: null });
    expect((await me(app, cookie)).coachKey.saved).toBeNull();
  });

  it('checks the deep model too and keeps it', async () => {
    const { app, keyChecks } = await setup();
    const { cookie } = await signUp(app);
    keyChecks.set('llama-deep', 'unknown-model');
    const unknown = await put(app, { ...BODY, modelDeep: 'llama-deep' }, cookie);
    expect(unknown.statusCode).toBe(422);
    expect(unknown.json()).toMatchObject({ reason: 'unknown-model' });
    keyChecks.delete('llama-deep');
    const saved = await put(app, { ...BODY, modelDeep: 'llama-deep' }, cookie);
    expect(saved.json<CoachKeyView>().saved).toEqual({ ...SAVED, modelDeep: 'llama-deep' });
  });

  it('refuses visitors, bad fields, and keys the server refuses or cannot check', async () => {
    const { app, accounts, keyChecks } = await setup();
    expect((await put(app, BODY)).statusCode).toBe(401);
    expect((await app.inject({ method: 'DELETE', url: '/account/coach-key' })).statusCode).toBe(
      401,
    );
    const { cookie } = await signUp(app);
    for (const bad of [
      {},
      { ...BODY, baseUrl: 'http://api.groq.com/openai/v1' },
      { ...BODY, baseUrl: 'not a url' },
      { ...BODY, key: ' ' },
      { ...BODY, modelFast: '' },
    ]) {
      expect((await put(app, bad, cookie)).statusCode, JSON.stringify(bad)).toBe(400);
    }
    for (const [check, status] of [
      ['refused', 422],
      ['no-credit', 422],
      ['private-address', 422],
      ['unreachable', 502],
    ] as const) {
      keyChecks.set('llama-fast', check);
      const refused = await put(app, BODY, cookie);
      expect(refused.statusCode).toBe(status);
      expect(refused.json()).toMatchObject({ reason: check });
    }
    expect(accounts.accounts[0]!.coachKey).toBeNull();
  });

  it('is off without an encryption key', async () => {
    const { app } = await setup({ coachKeys: false });
    const { cookie } = await signUp(app);
    expect((await me(app, cookie)).coachKey).toEqual({ available: false, saved: null });
    expect((await put(app, BODY, cookie)).statusCode).toBe(503);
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
    const built: OpenAICompatibleOptions[] = [];
    const sealed = sealCoachKey(KEY, COACH_SECRET, 'a1');
    const endpoint = {
      coachKeyHint: 'WXYZ',
      coachBaseUrl: SAVED.baseUrl,
      coachModelFast: SAVED.modelFast,
      coachModelDeep: null,
    };
    const rows: Record<string, Partial<Account>> = {
      a1: { coachKey: sealed, ...endpoint },
      a2: { coachKey: null },
      a3: { coachKey: 'v1.bad', ...endpoint },
      a5: { coachKey: sealed, coachKeyHint: 'WXYZ' },
    };
    const accounts = { byId: async (id: string) => (rows[id] ?? null) as Account | null };
    const own = ownCoach({
      accounts,
      secret: COACH_SECRET,
      coach: shared,
      model: (options) => (built.push(options), model),
      log,
    });
    expect((await own('a1'))?.llmEnabled).toBe(true);
    expect(built).toEqual([{ baseURL: SAVED.baseUrl, apiKey: KEY }]);
    expect(await own('a2')).toBeNull();
    expect(await own('a3')).toBeNull();
    expect(await own('a4')).toBeNull();
    expect(await own('a5')).toBeNull();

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
