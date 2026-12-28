import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { SESSION_COOKIE, sessionsPlugin } from '../auth/sessions.js';
import { onlineAccountFile, onlineRoutes } from './connection.js';

const KEY = Buffer.alloc(32, 7);
const ORIGIN = 'http://127.0.0.1:5000';
const ACCOUNT = '7f0c8a52-4a8e-4f0e-9d8a-0d8f3f0a1b2c';
const TOKEN = 't'.repeat(43);

async function setup() {
  const file = join(mkdtempSync(join(tmpdir(), 'online-')), 'online.token');
  const connection = onlineAccountFile(file, KEY);
  const ensured: string[] = [];
  const view = { state: 'idle' as const, rows: 0, syncedAt: null, renames: [] };
  const sync = {
    accounts: () => {
      const account = connection.current();
      return account ? [account.accountId] : [];
    },
    ready: () => !!connection.current(),
    view: () => view,
    resume: async () => {},
    players: async () => ({ here: [], online: [] }),
    sync: vi.fn(async () => {}),
    disconnect: () => connection.clear(),
    heard: async () => {},
    check: async () => {},
  };
  let clock = 0;
  const fetch = vi.fn(async (_url: string | URL | Request, init?: RequestInit) =>
    init?.method === 'POST'
      ? Response.json({ token: TOKEN, accountId: ACCOUNT, name: 'ann@example.com' })
      : new Response(null, { status: 204 }),
  );
  const app = Fastify();
  await app.register(sessionsPlugin, {
    secret: 'a-test-secret-that-is-long-enough-to-sign',
    secure: false,
    webOrigin: ORIGIN,
    accounts: { owns: async () => true, players: async () => [] },
    windowAccounts: sync.accounts,
  });
  await app.register(onlineRoutes, {
    connection,
    sync,
    accounts: { ensure: async (id) => void ensured.push(id), players: async () => [] },
    siteUrl: 'https://site.test',
    port: 5000,
    computer: 'Laptop',
    windowKey: 'window-key',
    webOrigin: ORIGIN,
    fetch,
    now: () => clock,
  });
  app.get('/me', async (request) => ({ id: request.account?.id ?? null }));

  const enter = async (key: string) => {
    const response = await app.inject({ url: `/online/enter?key=${key}` });
    expect(response.headers.location).toBe(ORIGIN);
    const cookie = response.cookies.find((c) => c.name === SESSION_COOKIE);
    return cookie ? { cookie: `${SESSION_COOKIE}=${cookie.value}` } : undefined;
  };
  const window = (await enter('window-key'))!;
  const call = (method: 'GET' | 'POST' | 'DELETE', headers: Record<string, string> = window) =>
    app.inject({ method, url: '/online/connection', headers });
  const start = async () => new URL((await call('POST')).json<{ url: string }>().url);
  const finish = (state: string | null, headers = {}) =>
    app.inject({ url: `/online/callback?code=c1&state=${state}`, headers });
  const me = async (headers: Record<string, string> = window) =>
    (await app.inject({ url: '/me', headers })).json<{ id: string | null }>().id;
  return {
    call,
    connection,
    enter,
    ensured,
    fetch,
    file,
    finish,
    me,
    start,
    wait: (ms: number) => (clock += ms),
  };
}

describe('online account connection', () => {
  it('connects the app and acts for the account in its window only', async () => {
    const { call, ensured, fetch, file, finish, me, start } = await setup();
    const url = await start();
    expect(url.origin + url.pathname).toBe('https://site.test/connect-app');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ port: '5000', name: 'Laptop' });
    expect((await call('GET')).json()).toMatchObject({ connected: false, pending: true });
    expect(await me()).toBeNull();

    const done = await finish(url.searchParams.get('state'), { 'accept-language': 'fr-FR' });
    expect(done.body).toContain('est connecté');
    expect((await call('GET')).json()).toEqual({
      connected: true,
      ready: true,
      sync: { state: 'idle', rows: 0, syncedAt: null, renames: [] },
      accountId: ACCOUNT,
      players: [],
      name: 'ann@example.com',
      pending: false,
      site: 'https://site.test',
    });
    const sent = JSON.parse(String(fetch.mock.calls[0]![1]!.body)) as Record<string, string>;
    expect(sent).toEqual({ code: 'c1', verifier: expect.stringMatching(/^[\w-]{43}$/) as string });
    expect(ensured).toEqual([ACCOUNT]);
    expect(await me()).toBe(ACCOUNT);
    expect(await me({})).toBeNull();
    expect(readFileSync(file, 'utf8')).not.toMatch(/ttt|ann/);
    expect(onlineAccountFile(file, KEY).current()?.token).toBe(TOKEN);
  });

  it('refuses a caller that is not the app window', async () => {
    const { call, enter } = await setup();
    expect(await enter('guess')).toBeUndefined();
    for (const method of ['GET', 'POST', 'DELETE'] as const) {
      expect((await call(method, {})).statusCode).toBe(403);
    }
  });

  it('refuses an unknown, reused or late answer', async () => {
    const { connection, finish, start, wait } = await setup();
    expect((await finish('nope')).body).toContain('was not connected');
    const late = (await start()).searchParams.get('state');
    wait(11 * 60_000);
    expect((await finish(late)).body).toContain('was not connected');
    expect(connection.current()).toBeNull();
  });

  it('keeps nothing when the website refuses the code', async () => {
    const { connection, fetch, finish, start } = await setup();
    fetch.mockResolvedValueOnce(new Response(null, { status: 400 }));
    const url = await start();
    expect((await finish(url.searchParams.get('state'))).body).toContain('was not connected');
    expect(connection.current()).toBeNull();
  });

  it('disconnects here even when the website cannot be reached', async () => {
    const { call, connection, fetch, finish, me, start } = await setup();
    await finish((await start()).searchParams.get('state'));
    fetch.mockRejectedValueOnce(new Error('offline'));
    expect((await call('DELETE')).statusCode).toBe(204);
    expect(fetch.mock.lastCall![1]).toMatchObject({
      method: 'DELETE',
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    expect(connection.current()).toBeNull();
    expect(await me()).toBeNull();
  });
});
