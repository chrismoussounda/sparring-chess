import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { fileConnection, lichessConnectionRoutes } from './connection.js';

const KEY = Buffer.alloc(32, 7);
const auth = { authorization: 'Bearer bob-token' };

function lichess() {
  return vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    if (path === '/api/token' && init?.method === 'POST') {
      return Response.json({ access_token: 'lip_abc' });
    }
    if (path === '/api/account') return Response.json({ id: 'bob', username: 'Bob' });
    if (path === '/api/token' && init?.method === 'DELETE')
      return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  });
}

async function setup(fetch: Mock<typeof globalThis.fetch> = lichess(), now?: () => number) {
  const file = join(mkdtempSync(join(tmpdir(), 'lichess-')), 'lichess.token');
  const connection = fileConnection(file, KEY);
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const app = Fastify();
  await app.register(lichessConnectionRoutes, {
    connection,
    players,
    apiUrl: 'http://127.0.0.1:5000/api',
    clientId: 'sparring',
    fetch,
    now,
  });
  return { app, connection, file, fetch };
}

async function start(app: Awaited<ReturnType<typeof setup>>['app']) {
  const res = await app.inject({ method: 'POST', url: '/lichess/connection', headers: auth });
  const url = new URL(res.json<{ url: string }>().url);
  return url.searchParams;
}

describe('Lichess connection', () => {
  it('connects an account and keeps its token sealed in the file', async () => {
    const { app, connection, file, fetch } = await setup();
    expect((await app.inject({ url: '/lichess/connection' })).json()).toEqual({
      username: null,
      pending: false,
    });

    const params = await start(app);
    expect(params.get('redirect_uri')).toBe(
      'http://127.0.0.1:5000/api/lichess/connection/callback',
    );
    expect(params.get('code_challenge_method')).toBe('S256');
    expect(params.has('scope')).toBe(false);

    const done = await app.inject({
      url: `/lichess/connection/callback?code=c1&state=${params.get('state')}`,
      headers: { 'accept-language': 'fr-FR' },
    });
    expect(done.body).toContain('Compte Lichess Bob connecté');
    expect(connection.token()).toBe('lip_abc');
    expect((await app.inject({ url: '/lichess/connection' })).json()).toEqual({
      username: 'Bob',
      pending: false,
    });
    expect(readFileSync(file, 'utf8')).not.toMatch(/lip_abc|Bob/);
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(fileConnection(file, KEY).token()).toBe('lip_abc');
    expect(fileConnection(file, KEY).username()).toBe('Bob');
    expect(fileConnection(file, Buffer.alloc(32, 8)).username()).toBeNull();

    const body = new URLSearchParams(String(fetch.mock.calls[0]![1]!.body));
    expect(body.get('code_verifier')).toBeTruthy();
    expect(body.get('redirect_uri')).toBe(params.get('redirect_uri'));
  });

  it('refuses an unknown or reused state and a cancelled sign-in', async () => {
    const { app, connection } = await setup();
    const unknown = await app.inject({ url: '/lichess/connection/callback?code=c1&state=nope' });
    expect(unknown.body).toContain('was not connected');

    const params = await start(app);
    const cancelled = await app.inject({
      url: `/lichess/connection/callback?error=access_denied&state=${params.get('state')}`,
    });
    expect(cancelled.body).toContain('was not connected');
    const reused = await app.inject({
      url: `/lichess/connection/callback?code=c1&state=${params.get('state')}`,
    });
    expect(reused.body).toContain('was not connected');
    expect(connection.token()).toBeNull();
  });

  it('tells a sign-in is pending until it is cancelled or expires', async () => {
    let time = 0;
    const { app } = await setup(lichess(), () => time);
    const pending = async () =>
      (await app.inject({ url: '/lichess/connection' })).json<{ pending: boolean }>().pending;
    const params = await start(app);
    expect(await pending()).toBe(true);
    await app.inject({
      url: `/lichess/connection/callback?error=access_denied&state=${params.get('state')}`,
    });
    expect(await pending()).toBe(false);

    await start(app);
    time = 10 * 60_000;
    expect(await pending()).toBe(false);
  });

  it('stays pending while the approved sign-in is finished with Lichess', async () => {
    const answer = lichess();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { app } = await setup(
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        await held;
        return answer(url, init);
      }),
    );
    const view = async () => (await app.inject({ url: '/lichess/connection' })).json();
    const state = (await start(app)).get('state');
    const done = app.inject({ url: `/lichess/connection/callback?code=c1&state=${state}` });
    expect(await view()).toEqual({ username: null, pending: true });
    release();
    await done;
    expect(await view()).toEqual({ username: 'Bob', pending: false });
  });

  it('drops a sign-in under way when disconnected', async () => {
    const { app, connection } = await setup();
    const state = (await start(app)).get('state');
    await app.inject({ method: 'DELETE', url: '/lichess/connection' });
    await app.inject({ url: `/lichess/connection/callback?code=c1&state=${state}` });
    expect(connection.token()).toBeNull();
  });

  it('keeps no token when disconnected while Lichess finishes the sign-in', async () => {
    const answer = lichess();
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    const { app, connection, fetch } = await setup(
      vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        await held;
        return answer(url, init);
      }),
    );
    const state = (await start(app)).get('state');
    const done = app.inject({ url: `/lichess/connection/callback?code=c1&state=${state}` });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await app.inject({ method: 'DELETE', url: '/lichess/connection' });
    release();
    expect((await done).body).toContain('was not connected');
    expect(connection.token()).toBeNull();
    expect(fetch.mock.lastCall![1]!.method).toBe('DELETE');
  });

  it('answers without waiting for Lichess to revoke', async () => {
    const { app, connection } = await setup(vi.fn(() => new Promise<Response>(() => {})));
    await connection.save('lip_abc', 'Bob');
    const res = await app.inject({ method: 'DELETE', url: '/lichess/connection' });
    expect(res.statusCode).toBe(204);
  });

  it('forgets a refused token only while it is the one in use', async () => {
    const { connection, file } = await setup();
    await connection.save('lip_old', 'Bob');
    await Promise.all([connection.forget('lip_old'), connection.save('lip_new', 'Bob')]);
    await connection.forget('lip_old');
    expect(connection.token()).toBe('lip_new');
    expect(fileConnection(file, KEY).token()).toBe('lip_new');
  });

  it('forgets the token in memory even when its file cannot be deleted', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'lichess-'));
    const connection = fileConnection(folder, KEY);
    await expect(connection.save('lip_abc', 'Bob')).rejects.toThrow();
    expect(connection.token()).toBeNull();
    await expect(connection.clear()).rejects.toThrow();
    expect(connection.token()).toBeNull();
  });

  it('revokes the token it replaces, and one it could not keep', async () => {
    const revoked = (fetch: Awaited<ReturnType<typeof setup>>['fetch']) =>
      fetch.mock.calls
        .filter(([, init]) => init?.method === 'DELETE')
        .map(([, init]) => new Headers(init?.headers).get('authorization'));
    const again = await setup();
    await again.connection.save('lip_old', 'Bob');
    const params = await start(again.app);
    await again.app.inject({
      url: `/lichess/connection/callback?code=c1&state=${params.get('state')}`,
    });
    expect(again.connection.token()).toBe('lip_abc');
    expect(revoked(again.fetch)).toEqual(['Bearer lip_old']);

    const down = lichess();
    const failing = await setup(
      vi.fn(async (url: string | URL | Request, init?: RequestInit) =>
        new URL(String(url)).pathname === '/api/account'
          ? new Response(null, { status: 500 })
          : down(url, init),
      ),
    );
    const state = (await start(failing.app)).get('state');
    const res = await failing.app.inject({
      url: `/lichess/connection/callback?code=c1&state=${state}`,
    });
    expect(res.body).toContain('was not connected');
    expect(failing.connection.token()).toBeNull();
    expect(revoked(failing.fetch)).toEqual(['Bearer lip_abc']);
  });

  it('asks for the device player to connect, not to disconnect, which revokes the token', async () => {
    const { app, connection, file, fetch } = await setup();
    await connection.save('lip_abc', 'Bob');
    expect((await app.inject({ method: 'POST', url: '/lichess/connection' })).statusCode).toBe(401);

    const res = await app.inject({ method: 'DELETE', url: '/lichess/connection' });
    expect(res.statusCode).toBe(204);
    expect(connection.token()).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      'https://lichess.org/api/token',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
