import { createHash } from 'node:crypto';
import type { ChangesRepo } from '@sparring/db';
import type { AppConnectionView, AppTokenView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { syncRoutes } from '../sync/routes.js';
import { appConnectionRoutes, appTokenHook } from './app-routes.js';
import { memoryAppConnectionRepo } from './memory.js';
import { SESSION_COOKIE } from './sessions.js';
import { post, setup, signUp } from './testing.js';

const VERIFIER = 'v'.repeat(43);
const STATE = 's'.repeat(43);
const LINK = {
  challenge: createHash('sha256').update(VERIFIER).digest('base64url'),
  state: STATE,
  port: 53565,
  name: 'Laptop',
};

async function connectApp(now?: () => Date) {
  const { app, accounts } = await setup();
  const deps = { apps: memoryAppConnectionRepo(), accounts, ...(now && { now }) };
  const pulls: string[] = [];
  const changes = {
    pull: async (accountId: string) => {
      pulls.push(accountId);
      return { changes: [], cursor: '0.0', more: false };
    },
  } as unknown as ChangesRepo;
  await app.register(appConnectionRoutes, deps);
  await app.register(async (scope) => {
    scope.addHook('onRequest', appTokenHook(deps));
    await scope.register(syncRoutes, { changes, players: async () => [], schema: 'v1' });
  });
  const { cookie } = await signUp(app);
  const authorize = async () => {
    const response = await post(app, '/account/apps/authorize', LINK, cookie);
    return new URL(response.json<{ redirect: string }>().redirect);
  };
  const connect = async () => {
    const code = (await authorize()).searchParams.get('code')!;
    const response = await post(app, '/account/apps/token', { code, verifier: VERIFIER });
    return response.json<AppTokenView>();
  };
  return { app, cookie, accounts, pulls, authorize, connect };
}

const as = (token: string) => ({ authorization: `Bearer ${token}` });

describe('app connections', () => {
  it('sends the browser back to the app on this computer', async () => {
    const { authorize } = await connectApp();
    const back = await authorize();
    expect(back.origin).toBe('http://127.0.0.1:53565');
    expect(back.pathname).toBe('/api/online/callback');
    expect(back.searchParams.get('state')).toBe(STATE);
  });

  it('only connects a signed-in account, with a well-formed link', async () => {
    const { app, cookie } = await connectApp();
    expect((await post(app, '/account/apps/authorize', LINK)).statusCode).toBe(401);
    for (const bad of [{ port: 80 }, { challenge: 'short' }, { name: ' ' }]) {
      const response = await post(app, '/account/apps/authorize', { ...LINK, ...bad }, cookie);
      expect(response.statusCode).toBe(400);
    }
  });

  it('gives a token once, to the app that holds the verifier', async () => {
    const { app, authorize } = await connectApp();
    const exchange = (code: string, verifier: string) =>
      post(app, '/account/apps/token', { code, verifier });
    const stolen = (await authorize()).searchParams.get('code')!;
    expect((await exchange(stolen, 'x'.repeat(43))).statusCode).toBe(400);
    expect((await exchange(stolen, VERIFIER)).statusCode).toBe(400);
    const code = (await authorize()).searchParams.get('code')!;
    expect((await exchange(code, VERIFIER)).statusCode).toBe(201);
    expect((await exchange(code, VERIFIER)).statusCode).toBe(400);
  });

  it('refuses a code left too long', async () => {
    const { app, authorize } = await connectApp(() => new Date(Date.now() - 6 * 60_000));
    const code = (await authorize()).searchParams.get('code')!;
    const response = await post(app, '/account/apps/token', { code, verifier: VERIFIER });
    expect(response.statusCode).toBe(400);
  });

  it('opens the sync to the token, not the account', async () => {
    const { app, accounts, pulls, connect } = await connectApp();
    const { token, accountId, email } = await connect();
    expect(email).toBe('ann@example.com');
    expect(accountId).toBe(accounts.accounts[0]!.id);
    const pull = await app.inject({ url: '/sync/pull', headers: as(token) });
    expect(pull.statusCode).toBe(200);
    expect(pulls).toEqual([accountId]);
    for (const url of ['/account', '/account/apps']) {
      expect((await app.inject({ url, headers: as(token) })).statusCode).toBe(401);
    }
    const unknown = await app.inject({ url: '/sync/pull', headers: as('x'.repeat(43)) });
    expect(unknown.statusCode).toBe(401);
  });

  it('is disconnected from the site or by the app itself', async () => {
    const { app, cookie, connect } = await connectApp();
    const cookies = { [SESSION_COOKIE]: cookie };
    const [first, second] = [await connect(), await connect()];
    const listed = (await app.inject({ url: '/account/apps', cookies })).json<
      AppConnectionView[]
    >();
    expect(listed.map((c) => c.name)).toEqual(['Laptop', 'Laptop']);
    const remove = (id: string, auth: object) =>
      app.inject({ method: 'DELETE', url: `/account/apps/${id}`, ...auth });
    expect((await remove(listed[0]!.id, { cookies })).statusCode).toBe(204);
    expect((await remove(listed[0]!.id, { cookies })).statusCode).toBe(404);
    expect((await app.inject({ url: '/sync/pull', headers: as(first.token) })).statusCode).toBe(
      401,
    );
    expect((await remove('current', { headers: as(second.token) })).statusCode).toBe(204);
    expect((await app.inject({ url: '/account/apps', cookies })).json()).toEqual([]);
  });
});
