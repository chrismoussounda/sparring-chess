import type { ChangesRepo, SyncChange } from '@sparring/db';
import { describe, expect, it } from 'vitest';
import { SESSION_COOKIE } from '../auth/sessions.js';
import { setup, signUp } from '../auth/testing.js';
import { syncRoutes } from './routes.js';

function fakeChanges() {
  const calls: unknown[][] = [];
  const changes: Pick<ChangesRepo, 'pull' | 'push'> = {
    async pull(...args) {
      calls.push(['pull', ...args]);
      return { changes: [], cursor: '7.9', more: false };
    },
    async push(...args) {
      calls.push(['push', ...args]);
      return { applied: args[2].length, rejected: [] };
    },
  };
  return { changes, calls };
}

async function syncApp() {
  const { app, accounts } = await setup();
  const fake = fakeChanges();
  const players = async () => [
    { handle: 'ann', displayName: 'Ann', chesscomUsername: 'ann', lichessUsername: null, games: 3 },
  ];
  await app.register(syncRoutes, { changes: fake.changes, players, schema: 'v1' });
  const { cookie } = await signUp(app);
  return { app, cookie, accountId: accounts.accounts[0]!.id, ...fake };
}

const CHANGE: SyncChange = {
  table: 'badges',
  key: { player_id: 'p1', key: 'first-win' },
  row: { player_id: 'p1', key: 'first-win', earned_at: '2026-12-16T10:00:00.000Z' },
  changedAt: '2026-12-16T10:00:00.000Z',
};

describe('sync routes', () => {
  it('lists the players, and answers only an app of the same version', async () => {
    const { app, cookie } = await syncApp();
    const list = (headers = {}) =>
      app.inject({ url: '/sync/players', headers, cookies: { [SESSION_COOKIE]: cookie } });
    expect((await list({ 'x-sync-schema': 'v1' })).json()).toMatchObject([
      { handle: 'ann', games: 3 },
    ]);
    expect((await list({ 'x-sync-schema': 'v0' })).statusCode).toBe(409);
  });

  it('pull pages from the cursor for the signed-in account', async () => {
    const { app, cookie, accountId, calls } = await syncApp();
    const response = await app.inject({
      url: '/sync/pull?since=5.12&limit=50',
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ changes: [], cursor: '7.9', more: false });
    expect(calls).toEqual([['pull', accountId, '5.12', 50, undefined]]);

    await app.inject({ url: '/sync/pull?device=laptop', cookies: { [SESSION_COOKIE]: cookie } });
    expect(calls[1]).toEqual(['pull', accountId, null, 500, 'laptop']);
  });

  it('push hands the device and its changes over', async () => {
    const { app, cookie, accountId, calls } = await syncApp();
    const response = await app.inject({
      method: 'POST',
      url: '/sync/push',
      payload: { device: 'laptop', changes: [CHANGE, { ...CHANGE, row: null }] },
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(response.json()).toEqual({ applied: 2, rejected: [] });
    expect(calls).toEqual([['push', accountId, 'laptop', [CHANGE, { ...CHANGE, row: null }]]]);
  });

  it('needs an account and a valid body or cursor', async () => {
    const { app, cookie, calls } = await syncApp();
    expect((await app.inject({ url: '/sync/pull' })).statusCode).toBe(401);
    const push = (payload: object) =>
      app.inject({
        method: 'POST',
        url: '/sync/push',
        payload,
        cookies: { [SESSION_COOKIE]: cookie },
      });
    expect((await app.inject({ method: 'POST', url: '/sync/push', payload: {} })).statusCode).toBe(
      401,
    );
    for (const since of ['abc', '1', '1.2.3', `${'9'.repeat(30)}.1`]) {
      const response = await app.inject({
        url: `/sync/pull?since=${since}`,
        cookies: { [SESSION_COOKIE]: cookie },
      });
      expect(response.statusCode).toBe(400);
    }
    expect((await push({ device: '', changes: [] })).statusCode).toBe(400);
    expect(
      (await push({ device: 'd', changes: [{ ...CHANGE, changedAt: 'now' }] })).statusCode,
    ).toBe(400);
    expect(
      (await push({ device: 'd', changes: Array.from({ length: 501 }, () => CHANGE) })).statusCode,
    ).toBe(400);
    expect(calls).toEqual([]);
  });
});
