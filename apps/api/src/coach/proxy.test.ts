import { CoachBudget, MemoryStore, type CoachModel, type CoachRequest } from '@sparring/coach';
import { describe, expect, it } from 'vitest';
import type { OwnCoachModel } from '../auth/coachKey.js';
import { SESSION_COOKIE } from '../auth/sessions.js';
import { setup, signUp } from '../auth/testing.js';
import { coachProxyRoutes } from './proxy.js';

const REQUEST = { tier: 'deep', system: 's', prompt: 'p', effort: 'medium' };

async function proxyApp(model: CoachModel | null, callsPerAccount = 2, own?: OwnCoachModel) {
  const { app } = await setup();
  const store = new MemoryStore();
  await app.register(coachProxyRoutes, {
    model,
    budget: new CoachBudget(store, { messagesPerPlayer: callsPerAccount, tokensPerDay: 1000 }),
    models: { fast: 'haiku', deep: 'sonnet' },
    own,
  });
  const { cookie } = await signUp(app);
  const call = (payload: object = REQUEST, withCookie = true) =>
    app.inject({
      method: 'POST',
      url: '/coach/proxy',
      payload,
      ...(withCookie && { cookies: { [SESSION_COOKIE]: cookie } }),
    });
  return { call, store };
}

const lines = (body: string) =>
  body
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as unknown);

describe('coach proxy', () => {
  it('streams the model text and the reply, and counts the call and its tokens', async () => {
    const seen: CoachRequest[] = [];
    const { call, store } = await proxyApp({
      async complete(request, onText) {
        seen.push(request);
        onText?.('Nf3 ');
        onText?.('holds.');
        return { text: 'Nf3 holds.', inputTokens: 30, outputTokens: 5, refused: false };
      },
    });
    const response = await call();
    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/x-ndjson');
    expect(lines(response.body)).toEqual([
      { delta: 'Nf3 ' },
      { delta: 'holds.' },
      { reply: { text: 'Nf3 holds.', inputTokens: 30, outputTokens: 5, refused: false } },
    ]);
    expect(seen).toEqual([{ model: 'sonnet', system: 's', prompt: 'p', effort: 'medium' }]);
    const day = new Date().toISOString().slice(0, 10);
    expect(await store.get(`coach:tokens:${day}`)).toBe('35');
  });

  it('gives the call back when the model fails or refuses, and stops at the limit', async () => {
    let outcome: 'fail' | 'refuse' | 'answer' = 'fail';
    const { call } = await proxyApp(
      {
        async complete() {
          if (outcome === 'fail') throw new Error('overloaded');
          return { text: '', inputTokens: 1, outputTokens: 1, refused: outcome === 'refuse' };
        },
      },
      1,
    );
    expect(lines((await call()).body)).toEqual([{ error: 'model-failed' }]);
    outcome = 'refuse';
    expect(lines((await call()).body)).toMatchObject([{ reply: { refused: true } }]);
    outcome = 'answer';
    expect((await call()).statusCode).toBe(200);
    const limited = await call();
    expect(limited.statusCode).toBe(429);
    expect(limited.json()).toEqual({ error: 'player-limit' });
  });

  it('needs an account, a valid call and a model', async () => {
    const model: CoachModel = {
      complete: async () => ({ text: '', inputTokens: 0, outputTokens: 0, refused: false }),
    };
    const { call } = await proxyApp(model);
    expect((await call(REQUEST, false)).statusCode).toBe(401);
    expect((await call({ ...REQUEST, tier: 'opus' })).statusCode).toBe(400);
    expect((await call({ ...REQUEST, prompt: 'x'.repeat(32_001) })).statusCode).toBe(400);
    const { call: noModel } = await proxyApp(null);
    expect((await noModel()).statusCode).toBe(503);
  });

  it("uses the account's own key, without the quota", async () => {
    const seen: string[] = [];
    const own: OwnCoachModel = async () => ({
      model: {
        async complete(request) {
          seen.push(request.model);
          return { text: 'ok', inputTokens: 1, outputTokens: 1, refused: false };
        },
      },
      models: { fast: 'my-fast', deep: 'my-deep' },
    });
    const { call } = await proxyApp(null, 0, own);
    const response = await call();
    expect(response.statusCode).toBe(200);
    expect(lines(response.body)).toMatchObject([{ reply: { text: 'ok' } }]);
    expect(seen).toEqual(['my-deep']);
  });
});
