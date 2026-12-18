import { tmpdir } from 'node:os';
import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { post, setup, signUp } from './auth/testing.js';
import { loadConfig } from './config.js';
import { GLOBAL_LIMIT, ruleFor } from './rateLimit.js';

const up = () => Promise.resolve();

describe('rate limits', () => {
  it('limits sign-in attempts per address', async () => {
    const { app } = await setup({ rateLimits: true });
    const signIn = (remoteAddress: string) =>
      app.inject({
        method: 'POST',
        url: '/account/signin',
        payload: { email: 'ann@example.com', password: 'wrong password' },
        remoteAddress,
      });
    for (let i = 0; i < 10; i++) expect((await signIn('10.0.0.1')).statusCode).toBe(401);
    const blocked = await signIn('10.0.0.1');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toMatchObject({ error: 'too many requests' });
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await signIn('10.0.0.2')).statusCode).toBe(401);
  });

  it('counts chess.com checks per account, wherever they come from', async () => {
    const { app, locations } = await setup({ rateLimits: true });
    await post(app, '/players', { username: 'bob' });
    const ann = (await signUp(app)).cookie;
    const eve = (await signUp(app, 'eve@example.com')).cookie;
    await post(app, '/account/players/bob/code', {}, ann);
    await post(app, '/account/players/bob/code', {}, eve);
    locations.set('bob', 'Paris');
    const check = (cookie: string, remoteAddress: string) =>
      app.inject({
        method: 'POST',
        url: '/account/players/bob/verify',
        cookies: { 'sparring.sid': cookie },
        remoteAddress,
      });
    for (let i = 0; i < 45; i++) {
      expect((await check(ann, `10.0.1.${i}`)).statusCode).toBe(409);
    }
    expect((await check(ann, '10.0.2.1')).statusCode).toBe(429);
    expect((await check(eve, '10.0.2.1')).statusCode).toBe(409);
  });

  it('counts only new chess.com players per address', async () => {
    const { app } = await setup({ rateLimits: true });
    const add = async (payload: object, remoteAddress = '10.0.0.1') =>
      (await app.inject({ method: 'POST', url: '/players', payload, remoteAddress })).statusCode;
    for (let i = 0; i < 10; i++) expect(await add({ username: `player${i}` })).toBe(201);
    expect(await add({ username: 'player10' })).toBe(429);
    for (let i = 0; i < 11; i++) expect(await add({ username: 'Player0' })).toBe(200);
    for (let i = 0; i < 11; i++) expect(await add({ name: 'Ann', new: true })).toBe(201);
    expect(await add({ username: 'player10' })).toBe(429);
    expect(await add({ username: 'player10' }, '10.0.0.2')).toBe(201);
  });

  it('limits new Sparring players per address', async () => {
    const { app } = await setup({ rateLimits: true });
    const add = async (remoteAddress = '10.0.0.1') =>
      (
        await app.inject({
          method: 'POST',
          url: '/players',
          payload: { name: 'Ann', new: true },
          remoteAddress,
        })
      ).statusCode;
    for (let i = 0; i < 30; i++) expect(await add()).toBe(201);
    expect(await add()).toBe(429);
    expect(await add('10.0.0.2')).toBe(201);
  });

  it('holds existing players to the global limit', async () => {
    const { app } = await setup({ rateLimits: true });
    const add = async () => (await post(app, '/players', { username: 'ann' })).statusCode;
    expect(await add()).toBe(201);
    for (let i = 0; i < GLOBAL_LIMIT.max; i++) expect(await add()).toBe(200);
    expect(await add()).toBe(429);
  });

  it('leaves the health check alone and limits everything else globally', async () => {
    const app = await buildApp({
      webOrigin: 'http://localhost:5173',
      version: 'test',
      checks: { database: up, engine: up },
      engine: null,
      rateLimits: true,
    });
    for (let i = 0; i < GLOBAL_LIMIT.max + 1; i++) {
      expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
    }
    const ask = () =>
      app.inject({
        method: 'POST',
        url: '/coach/ask',
        payload: { fen: 'nope', question: 'Hi', lang: 'en' },
      });
    for (let i = 0; i < 20; i++) expect((await ask()).statusCode).toBe(400);
    expect((await ask()).statusCode).toBe(429);
    await app.close();
  });

  it('keeps the rules when the API is mounted under /api', async () => {
    const app = await buildApp({
      webOrigin: 'http://127.0.0.1:3000',
      version: 'test',
      checks: { database: up, engine: up },
      engine: null,
      rateLimits: true,
      web: { dir: tmpdir() },
    });
    for (let i = 0; i < GLOBAL_LIMIT.max + 1; i++) {
      expect((await app.inject({ url: '/api/health' })).statusCode).toBe(200);
    }
    const ask = () =>
      app.inject({
        method: 'POST',
        url: '/api/coach/ask',
        payload: { fen: 'nope', question: 'Hi', lang: 'en' },
      });
    for (let i = 0; i < 20; i++) expect((await ask()).statusCode).toBe(400);
    expect((await ask()).statusCode).toBe(429);
    await app.close();
  });

  it('knows the stricter routes', () => {
    expect(ruleFor('GET', '/account/lichess/callback')).toMatchObject({ max: 20 });
    expect(ruleFor('GET', '/health')).toBe(false);
    expect(ruleFor('GET', '/games')).toBeUndefined();
    expect(ruleFor('PUT', '/account/coach-key')).toMatchObject({ max: 10, perAccount: true });
    expect(ruleFor('DELETE', '/account/coach-key')).toBeUndefined();
    expect(ruleFor('PUT', '/account/password')).toMatchObject({ max: 10, perAccount: true });
    expect(ruleFor('PUT', '/account/email')).toMatchObject({ max: 5, perAccount: true });
    expect(ruleFor('POST', '/coach/proxy')).toMatchObject({ max: 20, perAccount: true });
    expect(ruleFor('GET', '/players/:handle/export.json')).toMatchObject({ max: 10 });
    expect(ruleFor('GET', '/players/:handle/progress')).toBeUndefined();
    expect(ruleFor('POST', '/games/:id/comments')).toMatchObject({ max: 30, perAccount: true });
    expect(ruleFor('POST', '/players/:handle/sync')).toMatchObject({ max: 10 });
    expect(ruleFor('POST', '/scouts')).toMatchObject({ max: 10 });
  });
});

describe('TRUST_PROXY', () => {
  const base = { DATABASE_URL: 'postgres://u:p@localhost/db' };
  it.each([
    [undefined, false],
    ['false', false],
    ['true', true],
    ['loopback, 10.0.0.0/8', 'loopback, 10.0.0.0/8'],
  ])('reads %s', (value, expected) => {
    expect(loadConfig({ ...base, ...(value && { TRUST_PROXY: value }) }).TRUST_PROXY).toBe(
      expected,
    );
  });

  it('is required in production', () => {
    const production = { ...base, NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(32) };
    expect(() => loadConfig(production)).toThrow(/TRUST_PROXY is required/);
    expect(loadConfig({ ...production, TRUST_PROXY: 'false' }).TRUST_PROXY).toBe(false);
    expect(loadConfig({ ...production, TRUST_PROXY: 'loopback' }).TRUST_PROXY).toBe('loopback');
  });

  // Fastify trusts no proxy at all for a hop count, and "1" read as an address is no proxy either.
  it('refuses a hop count', () => {
    expect(() => loadConfig({ ...base, TRUST_PROXY: '1' })).toThrow(/not a hop count/);
  });

  it('takes the client address from Caddy only when told to trust it', async () => {
    const build = (trustProxy: boolean | string) =>
      buildApp(
        {
          webOrigin: 'http://localhost:5173',
          version: 'test',
          checks: { database: up, engine: up },
          engine: null,
          rateLimits: true,
        },
        { trustProxy },
      );
    for (const [trust, client] of [
      ['loopback', '203.0.113.9'],
      [false, '127.0.0.1'],
    ] as const) {
      const app = await build(trust);
      app.get('/ip', async (request) => request.ip);
      const response = await app.inject({
        url: '/ip',
        headers: { 'x-forwarded-for': '203.0.113.9' },
      });
      expect(response.body).toBe(client);
      await app.close();
    }
  });
});
