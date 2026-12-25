import { mkdtempSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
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

async function setup(fetch = lichess()) {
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
    expect((await app.inject({ url: '/lichess/connection' })).json()).toEqual({ username: null });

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
    expect((await app.inject({ url: '/lichess/connection' })).json()).toEqual({ username: 'Bob' });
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

  it('disconnects, revoking the token, and asks for the device player', async () => {
    const { app, connection, file, fetch } = await setup();
    await connection.save('lip_abc', 'Bob');
    expect((await app.inject({ method: 'DELETE', url: '/lichess/connection' })).statusCode).toBe(
      401,
    );
    expect((await app.inject({ method: 'POST', url: '/lichess/connection' })).statusCode).toBe(401);

    const res = await app.inject({ method: 'DELETE', url: '/lichess/connection', headers: auth });
    expect(res.statusCode).toBe(204);
    expect(connection.token()).toBeNull();
    expect(existsSync(file)).toBe(false);
    expect(fetch).toHaveBeenCalledWith(
      'https://lichess.org/api/token',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });
});
