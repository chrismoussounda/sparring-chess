import type { PlayerView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { hashToken } from '../players/repo.js';
import { PLAYER_HEADER } from './editor.js';
import { SESSION_COOKIE } from './sessions.js';
import { post, setup, signUp, type App } from './testing.js';

describe('who may edit a player', () => {
  async function owned() {
    const context = await setup();
    const { app, players, accounts } = context;
    const created = await post(app, '/players', { username: 'bob' });
    const token = created.json<{ token: string }>().token;
    const { cookie } = await signUp(app);
    const bob = players.rows[0]!;
    return { ...context, token, cookie, bob, claim: () => accounts.owners.set(bob.id, 'a1') };
  }

  const view = (app: App, headers: Record<string, string>, cookie?: string) =>
    app.inject({
      url: '/players/bob',
      headers,
      ...(cookie && { cookies: { [SESSION_COOKIE]: cookie } }),
    });

  it('moves editing from the device token to the account that owns the player', async () => {
    const { app, token, cookie, claim } = await owned();
    const device = { authorization: `Bearer ${token}` };
    expect((await view(app, device)).json<PlayerView>().canEdit).toBe(true);
    expect((await view(app, {}, cookie)).json<PlayerView>().canEdit).toBe(false);

    claim();
    expect((await view(app, device)).json<PlayerView>().canEdit).toBe(false);
    expect((await view(app, {}, cookie)).json<PlayerView>().canEdit).toBe(true);
    const removed = await app.inject({ method: 'DELETE', url: '/players/bob', headers: device });
    expect(removed.statusCode).toBe(403);
    const synced = await app.inject({
      method: 'POST',
      url: '/players/bob/sync',
      cookies: { [SESSION_COOKIE]: cookie },
    });
    expect(synced.statusCode).toBe(202);
  });

  it("acts for the account's player on routes that take no username", async () => {
    const { app, cookie, claim, bob, scores, token } = await owned();
    const profile = (headers: Record<string, string>) =>
      app.inject({ url: '/thinking/profile', headers, cookies: { [SESSION_COOKIE]: cookie } });
    expect((await profile({})).statusCode).toBe(401);
    claim();
    expect((await profile({})).statusCode).toBe(200);
    expect((await profile({ [PLAYER_HEADER]: 'bob' })).statusCode).toBe(200);
    expect((await profile({ [PLAYER_HEADER]: 'carl' })).statusCode).toBe(401);
    expect(scores).toEqual([bob.id, bob.id]);
    const device = await app.inject({
      url: '/thinking/profile',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(device.statusCode).toBe(401);
  });

  it('lets a device token edit only while no account owns the player', async () => {
    const { app, token, players, claim, bob } = await owned();
    expect(await players.tokenOwner(hashToken(token))).toBe(bob.id);
    const patch = () =>
      app.inject({
        method: 'PATCH',
        url: '/players/bob',
        payload: { lichessUsername: 'bobby' },
        headers: { authorization: `Bearer ${token}` },
      });
    expect((await patch()).statusCode).toBe(200);
    claim();
    expect((await patch()).statusCode).toBe(403);
  });
});
