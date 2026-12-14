import { RateLimited } from '@sparring/import';
import type { AccountView, ChesscomCode, PlayerView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { newVerificationCode } from './chesscom.js';
import { SESSION_COOKIE } from './sessions.js';
import { post, setup, signUp, type App } from './testing.js';

const askCode = (app: App, cookie?: string, username = 'bob') =>
  post(app, `/account/players/${username}/code`, {}, cookie);
const check = (app: App, cookie?: string, username = 'bob') =>
  post(app, `/account/players/${username}/verify`, {}, cookie);

const release = (app: App, cookie?: string, username = 'bob') =>
  app.inject({
    method: 'DELETE',
    url: `/account/players/${username}`,
    ...(cookie && { cookies: { [SESSION_COOKIE]: cookie } }),
  });

async function withPlayer() {
  const context = await setup();
  const created = await post(context.app, '/players', { username: 'bob' });
  const token = created.json<{ token: string }>().token;
  const { cookie } = await signUp(context.app);
  return { ...context, token, cookie };
}

describe('chess.com verification by Location code', () => {
  it('makes codes people can copy by hand', () => {
    for (let i = 0; i < 50; i++)
      expect(newVerificationCode()).toMatch(/^sparring-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('needs a signed-in account and a known player', async () => {
    const { app, cookie } = await withPlayer();
    expect((await askCode(app)).statusCode).toBe(401);
    expect((await check(app)).statusCode).toBe(401);
    expect((await askCode(app, cookie, 'nobody')).statusCode).toBe(404);
    expect((await check(app, cookie, 'nobody')).statusCode).toBe(404);
  });

  it('links the player to the account once the code is in the Location', async () => {
    const { app, cookie, token, locations } = await withPlayer();
    const asked = await askCode(app, cookie);
    expect(asked.statusCode).toBe(201);
    const { code, expiresAt } = asked.json<ChesscomCode>();
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now());
    expect((await askCode(app, cookie)).json<ChesscomCode>().code).toBe(code);

    locations.set('bob', 'Paris');
    expect((await check(app, cookie)).statusCode).toBe(409);
    locations.set('bob', `Paris ${code.toLowerCase()}`);
    expect((await check(app, cookie)).statusCode).toBe(204);

    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().players).toEqual(['bob']);
    const device = await app.inject({
      url: '/players/bob',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(device.json<PlayerView>().canEdit).toBe(false);
    expect((await askCode(app, cookie)).statusCode).toBe(409);
    locations.set('bob', 'Paris');
    expect((await check(app, cookie)).statusCode).toBe(204);
  });

  it('refuses a check without a live code', async () => {
    const { app, cookie, accounts, locations } = await withPlayer();
    locations.set('bob', 'sparring-AAAA');
    expect((await check(app, cookie)).statusCode).toBe(410);
    await askCode(app, cookie);
    const [key, live] = [...accounts.codes][0]!;
    accounts.codes.set(key, { ...live, expiresAt: new Date(Date.now() - 1) });
    locations.set('bob', live.code);
    expect((await check(app, cookie)).statusCode).toBe(410);
  });

  it('keeps each account its own code, and gives the player to whoever proves it', async () => {
    const { app, cookie, accounts, locations } = await withPlayer();
    const ann = (await askCode(app, cookie)).json<ChesscomCode>().code;
    const eve = (await signUp(app, 'eve@example.com')).cookie;
    await askCode(app, eve);

    locations.set('bob', ann);
    expect((await check(app, eve)).statusCode).toBe(409);
    expect((await check(app, cookie)).statusCode).toBe(204);
    const [bob] = [...accounts.owners.keys()];
    expect(accounts.owners.get(bob!)).toBe(accounts.accounts[0]!.id);

    locations.set('bob', (await askCode(app, eve)).json<ChesscomCode>().code);
    expect((await check(app, eve)).statusCode).toBe(204);
    expect(accounts.owners.get(bob!)).toBe(accounts.accounts[1]!.id);
  });

  it('tells chess.com failures apart from a missing code', async () => {
    const { app, cookie, locations } = await withPlayer();
    await askCode(app, cookie);
    locations.set('bob', new RateLimited(5000));
    expect((await check(app, cookie)).statusCode).toBe(429);
    locations.set('bob', new Error('down'));
    expect((await check(app, cookie)).statusCode).toBe(502);
    locations.delete('bob');
    expect((await check(app, cookie)).statusCode).toBe(404);
  });

  it('releases a player back to its devices, with its data', async () => {
    const { app, cookie, token, locations } = await withPlayer();
    locations.set('bob', (await askCode(app, cookie)).json<ChesscomCode>().code);
    await post(app, '/account/players/bob/verify', {}, cookie, {
      authorization: `Bearer ${token}`,
    });
    const eve = (await signUp(app, 'eve@example.com')).cookie;
    expect((await release(app)).statusCode).toBe(401);
    expect((await release(app, cookie, 'nobody')).statusCode).toBe(404);
    expect((await release(app, eve)).statusCode).toBe(404);

    expect((await release(app, cookie)).statusCode).toBe(204);
    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().players).toEqual([]);
    const device = await app.inject({
      url: '/players/bob',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(device.json<PlayerView>().canEdit).toBe(true);
    expect((await release(app, cookie)).statusCode).toBe(404);
    expect((await askCode(app, cookie)).statusCode).toBe(201);
  });
});

describe('claiming a Sparring player', () => {
  const claim = (app: App, handle: string, cookie?: string, token?: string) =>
    app.inject({
      method: 'POST',
      url: `/account/players/${handle}/claim`,
      ...(cookie && { cookies: { [SESSION_COOKIE]: cookie } }),
      ...(token && { headers: { authorization: `Bearer ${token}` } }),
    });

  async function withNewPlayer() {
    const context = await setup();
    const created = await post(context.app, '/players', { name: 'Ana', new: true });
    const { player, token } = created.json<{ player: PlayerView; token: string }>();
    const { cookie } = await signUp(context.app);
    return { ...context, handle: player.handle, token, cookie };
  }

  it('takes the player from the device that created it', async () => {
    const { app, handle, token, cookie } = await withNewPlayer();
    expect((await claim(app, handle, undefined, token)).statusCode).toBe(401);
    expect((await claim(app, handle, cookie)).statusCode).toBe(403);
    expect((await claim(app, handle, cookie, 'someone-else')).statusCode).toBe(403);
    expect((await claim(app, 'nobody.zz', cookie, token)).statusCode).toBe(404);

    expect((await claim(app, handle, cookie, token)).statusCode).toBe(204);
    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().players).toEqual([handle]);
    expect((await claim(app, handle, cookie, token)).statusCode).toBe(204);
  });

  it('does not let the device give an owned player to a second account', async () => {
    const { app, handle, token, cookie } = await withNewPlayer();
    await claim(app, handle, cookie, token);
    const other = await signUp(app, 'eve@example.com');
    expect((await claim(app, handle, other.cookie, token)).statusCode).toBe(403);
  });

  it('has no chess.com code to ask for or check', async () => {
    const { app, handle, cookie } = await withNewPlayer();
    expect((await askCode(app, cookie, handle)).statusCode).toBe(404);
    expect((await check(app, cookie, handle)).statusCode).toBe(404);
  });

  it('proves the chess.com username it linked', async () => {
    const { app, handle, token, cookie, locations } = await withNewPlayer();
    const linked = await app.inject({
      method: 'POST',
      url: `/players/${handle}/link`,
      headers: { authorization: `Bearer ${token}` },
      payload: { source: 'chesscom', username: 'Bob' },
    });
    expect(linked.statusCode).toBe(200);
    const asked = await askCode(app, cookie, 'Bob');
    expect(asked.statusCode).toBe(201);
    locations.set('bob', asked.json<ChesscomCode>().code);
    expect((await check(app, cookie, 'bob')).statusCode).toBe(204);
    const me = await app.inject({ url: '/account', cookies: { [SESSION_COOKIE]: cookie } });
    expect(me.json<AccountView>().players).toEqual([handle]);
  });
});
