import { RateLimited } from '@sparring/import';
import type {
  CreatePlayerResponse,
  LinkPlayerResponse,
  LinkRefused,
  PlayerView,
} from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { memoryPlayerRepo } from './repo.js';
import { playersRoutes } from './routes.js';

async function setup(
  chesscomExists: (u: string) => Promise<boolean> = async () => true,
  lichessExists: (u: string) => Promise<boolean> = async () => true,
) {
  const repo = memoryPlayerRepo();
  const synced: string[] = [];
  const older: string[] = [];
  const analysed: string[] = [];
  const rebuilt: string[] = [];
  const owned = new Set<string>();
  const app = Fastify();
  app.decorateRequest('account', null);
  app.addHook('onRequest', async (request) => {
    if (request.headers['x-test-account']) {
      request.account = {
        id: 'a1',
        owns: async (id) => owned.has(id),
        players: async () => repo.rows.filter((r) => owned.has(r.id)),
      };
    }
  });
  await app.register(playersRoutes, {
    repo,
    jobs: {
      sync: async (id, past) => void (past ? older : synced).push(id),
      analyse: async (id) => void analysed.push(id),
      skills: async (id) => void rebuilt.push(id),
    },
    chesscomExists,
    lichessExists,
  });
  return { app, repo, synced, older, analysed, rebuilt, owned };
}

const create = (app: Awaited<ReturnType<typeof setup>>['app'], username: string, token?: string) =>
  app.inject({
    method: 'POST',
    url: '/players',
    payload: { username },
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

describe('POST /players', () => {
  it('creates a player, returns a token once and starts the import', async () => {
    const { app, synced } = await setup();
    const first = await create(app, 'MChris105');
    expect(first.statusCode).toBe(201);
    const body = first.json<CreatePlayerResponse>();
    expect(body.player).toMatchObject({
      handle: 'mchris105',
      displayName: 'mchris105',
      origin: 'chesscom',
      level: 'standard',
      chesscomUsername: 'mchris105',
      canEdit: true,
    });
    expect(body.token).toMatch(/^[\w-]{43}$/);
    expect(synced).toEqual(['p1']);

    const again = await create(app, 'mchris105');
    expect(again.statusCode).toBe(200);
    expect(again.json<CreatePlayerResponse>()).toMatchObject({
      token: null,
      player: { canEdit: false },
    });
    const owner = await create(app, 'mchris105', body.token!);
    expect(owner.json<CreatePlayerResponse>().player.canEdit).toBe(true);
    expect(synced).toHaveLength(1);
  });

  it('refuses unknown chess.com players and reports chess.com errors', async () => {
    expect((await create((await setup(async () => false)).app, 'nobody')).statusCode).toBe(404);
    const limited = await setup(async () => {
      throw new RateLimited(1000);
    });
    expect((await create(limited.app, 'someone')).statusCode).toBe(429);
    expect((await create(limited.app, 'a b')).statusCode).toBe(400);
  });

  it('creates a Sparring player from a name, with no chess.com check or import', async () => {
    let checked = 0;
    const { app, synced } = await setup(async () => {
      checked++;
      return true;
    });
    const post = (payload: object) => app.inject({ method: 'POST', url: '/players', payload });

    const res = await post({ name: '  Ana Lucía ', new: true });
    expect(res.statusCode).toBe(201);
    const { player, token } = res.json<CreatePlayerResponse>();
    expect(player).toMatchObject({
      displayName: 'Ana Lucía',
      origin: 'sparring',
      level: 'new',
      chesscomUsername: null,
      canEdit: true,
    });
    expect(player.handle).toMatch(/^ana-lucia\.[a-z0-9]{2}$/);
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(checked).toBe(0);
    expect(synced).toEqual([]);

    const twin = (await post({ name: 'Ana Lucía', new: true })).json<CreatePlayerResponse>();
    expect(twin.player.handle).not.toBe(player.handle);
    const view = await app.inject({
      method: 'GET',
      url: `/players/${player.handle.toUpperCase()}`,
    });
    expect(view.json<PlayerView>()).toMatchObject({ displayName: 'Ana Lucía', canEdit: false });

    expect((await post({ name: '<script>', new: true })).statusCode).toBe(400);
    expect((await post({ name: 'Ana' })).statusCode).toBe(400);
  });

  it('tries longer handles when the short ones are taken', async () => {
    const { app, repo } = await setup();
    const taken = new Set<string>();
    const createSparring = repo.createSparring.bind(repo);
    repo.createSparring = async (name, handle) => {
      taken.add(handle);
      return handle.split('.')[1]!.length < 4 ? null : createSparring(name, handle);
    };
    const res = await app.inject({
      method: 'POST',
      url: '/players',
      payload: { name: 'Al', new: true },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json<CreatePlayerResponse>().player.handle).toMatch(/^al\.[a-z0-9]{4}$/);
    expect(taken.size).toBeGreaterThanOrEqual(3);

    repo.createSparring = async () => null;
    const full = await app.inject({
      method: 'POST',
      url: '/players',
      payload: { name: 'Al', new: true },
    });
    expect(full.statusCode).toBe(503);
  });
});

describe('player changes', () => {
  it('only the device with the token can change or delete', async () => {
    const { app, repo, synced } = await setup();
    const { token } = (await create(app, 'bob')).json<CreatePlayerResponse>();
    const auth = { authorization: `Bearer ${token}` };

    const view = await app.inject({ method: 'GET', url: '/players/BOB' });
    expect(view.json<PlayerView>()).toMatchObject({ handle: 'bob', canEdit: false });

    const link = {
      method: 'POST' as const,
      url: '/players/bob/link',
      payload: { source: 'lichess', username: 'Bob_L' },
    };
    expect((await app.inject(link)).statusCode).toBe(403);
    const linked = await app.inject({ ...link, headers: auth });
    expect(linked.json<LinkPlayerResponse>().player.lichessUsername).toBe('bob_l');
    const patch = { method: 'PATCH' as const, url: '/players/bob', headers: auth };
    expect((await app.inject({ ...patch, payload: { lichessUsername: 'other' } })).statusCode).toBe(
      400,
    );

    expect(
      (await app.inject({ method: 'POST', url: '/players/bob/sync', headers: auth })).statusCode,
    ).toBe(202);
    expect(synced).toHaveLength(3);

    const wrong = { authorization: 'Bearer nope' };
    expect(
      (await app.inject({ method: 'DELETE', url: '/players/bob', headers: wrong })).statusCode,
    ).toBe(403);
    expect(
      (await app.inject({ method: 'DELETE', url: '/players/bob', headers: auth })).statusCode,
    ).toBe(204);
    expect(repo.rows).toHaveLength(0);
    expect((await app.inject({ method: 'GET', url: '/players/bob' })).statusCode).toBe(404);
  });

  it('switches the level without touching the imports', async () => {
    const { app, synced, repo } = await setup();
    const { player, token } = (
      await app.inject({ method: 'POST', url: '/players', payload: { name: 'Léa', new: true } })
    ).json<CreatePlayerResponse>();
    const patch = (payload: object) =>
      app.inject({
        method: 'PATCH',
        url: `/players/${player.handle}`,
        payload,
        headers: { authorization: `Bearer ${token}` },
      });

    const row = repo.rows.find((r) => r.handle === player.handle)!;
    row.levelUp = true;
    expect((await patch({ levelUp: false })).json<PlayerView>().levelUp).toBe(false);
    row.levelUp = true;
    const res = await patch({ level: 'standard' });
    expect(res.statusCode).toBe(200);
    expect(res.json<PlayerView>()).toMatchObject({ level: 'standard', levelUp: false });
    expect(synced).toEqual([]);
    expect((await patch({ level: 'expert' })).statusCode).toBe(400);
    expect((await patch({})).statusCode).toBe(400);
  });

  it('turns the blunder warnings off and on', async () => {
    const { app } = await setup();
    const { player, token } = (
      await app.inject({ method: 'POST', url: '/players', payload: { name: 'Léa', new: true } })
    ).json<CreatePlayerResponse>();
    expect(player.coachSupport).toBe(3);
    const patch = (payload: object) =>
      app.inject({
        method: 'PATCH',
        url: `/players/${player.handle}`,
        payload,
        headers: { authorization: `Bearer ${token}` },
      });

    expect((await patch({ coachSupport: 0 })).json<PlayerView>().coachSupport).toBe(0);
    expect((await patch({ coachSupport: 3 })).json<PlayerView>().coachSupport).toBe(3);
    expect((await patch({ coachSupport: 5 })).statusCode).toBe(400);
  });
});

describe('POST /players/:handle/link', () => {
  async function newPlayer(app: Awaited<ReturnType<typeof setup>>['app'], name: string) {
    const res = await app.inject({ method: 'POST', url: '/players', payload: { name, new: true } });
    return res.json<CreatePlayerResponse>();
  }
  const link = (
    app: Awaited<ReturnType<typeof setup>>['app'],
    handle: string,
    payload: object,
    headers: Record<string, string> = {},
  ) => app.inject({ method: 'POST', url: `/players/${handle}/link`, payload, headers });

  it('checks the body and who asks', async () => {
    const { app } = await setup();
    const { player, token } = await newPlayer(app, 'Ana');
    const auth = { authorization: `Bearer ${token}` };
    expect(
      (await link(app, player.handle, { source: 'fide', username: 'ana' }, auth)).statusCode,
    ).toBe(400);
    expect(
      (await link(app, player.handle, { source: 'chesscom', username: 'a b' }, auth)).statusCode,
    ).toBe(400);
    expect(
      (await link(app, player.handle, { source: 'chesscom', username: 'ana' })).statusCode,
    ).toBe(403);
    expect(
      (await link(app, 'nobody', { source: 'chesscom', username: 'ana' }, auth)).statusCode,
    ).toBe(404);
  });

  it('links a free chess.com username and starts the import', async () => {
    const { app, synced, repo } = await setup(async (u) => u !== 'ghost');
    const { player, token } = await newPlayer(app, 'Ana');
    const auth = { authorization: `Bearer ${token}` };

    expect(
      (await link(app, player.handle, { source: 'chesscom', username: 'ghost' }, auth)).statusCode,
    ).toBe(404);
    const res = await link(app, player.handle, { source: 'chesscom', username: 'Ana_K' }, auth);
    expect(res.statusCode).toBe(200);
    expect(res.json<LinkPlayerResponse>()).toMatchObject({
      merged: false,
      player: { handle: player.handle, chesscomUsername: 'ana_k', canEdit: true },
    });
    expect(synced).toEqual(['p1']);

    const again = await link(app, player.handle, { source: 'chesscom', username: 'ana_k' }, auth);
    expect(again.json<LinkPlayerResponse>().merged).toBe(false);
    expect(synced).toHaveLength(1);
    const other = await link(app, player.handle, { source: 'chesscom', username: 'ana_z' }, auth);
    expect(other.statusCode).toBe(409);
    expect(other.json<LinkRefused>()).toEqual({ error: 'linked' });
    expect(repo.merged).toEqual([]);
  });

  it('reports chess.com errors', async () => {
    const { app } = await setup(async () => {
      throw new RateLimited(1000);
    });
    const { player, token } = await newPlayer(app, 'Ana');
    const res = await link(
      app,
      player.handle,
      { source: 'chesscom', username: 'ana_k' },
      { authorization: `Bearer ${token}` },
    );
    expect(res.statusCode).toBe(429);
  });

  it('links Lichess with no chess.com check', async () => {
    let checked = 0;
    const { app, synced } = await setup(async () => {
      checked++;
      return true;
    });
    const { player, token } = await newPlayer(app, 'Ana');
    const res = await link(
      app,
      player.handle,
      { source: 'lichess', username: 'Ana_L' },
      { authorization: `Bearer ${token}` },
    );
    expect(res.json<LinkPlayerResponse>()).toMatchObject({
      merged: false,
      player: { lichessUsername: 'ana_l', chesscomUsername: null },
    });
    expect(checked).toBe(0);
    expect(synced).toEqual(['p1']);
  });

  it('refuses an unknown Lichess username and reports Lichess errors', async () => {
    const { app, repo, synced } = await setup(undefined, async (u) => {
      if (u === 'busy') throw new RateLimited(1000);
      if (u === 'down') throw new Error('Lichess answered 500');
      return u !== 'ghost';
    });
    const { player, token } = await newPlayer(app, 'Ana');
    const status = async (username: string) =>
      (
        await link(
          app,
          player.handle,
          { source: 'lichess', username },
          { authorization: `Bearer ${token}` },
        )
      ).statusCode;
    expect([await status('ghost'), await status('busy'), await status('down')]).toEqual([
      404, 429, 502,
    ]);
    expect(repo.rows[0]!.lichessUsername).toBeNull();
    expect(synced).toEqual([]);
  });

  it('unlinks a site so another username can be linked', async () => {
    const { app } = await setup();
    const { player, token } = await newPlayer(app, 'Ana');
    const auth = { authorization: `Bearer ${token}` };
    await link(app, player.handle, { source: 'lichess', username: 'typo' }, auth);
    const unlink = (source: string, headers: Record<string, string> = auth) =>
      app.inject({ method: 'DELETE', url: `/players/${player.handle}/link/${source}`, headers });
    expect((await unlink('lichess', {})).statusCode).toBe(403);
    expect((await unlink('fide')).statusCode).toBe(404);
    expect((await unlink('lichess')).json<PlayerView>().lichessUsername).toBeNull();
    const again = await link(app, player.handle, { source: 'lichess', username: 'ana_l' }, auth);
    expect(again.json<LinkPlayerResponse>().player.lichessUsername).toBe('ana_l');
  });

  it('keeps the chess.com link of a player named after it', async () => {
    const { app, repo } = await setup();
    const { token } = (await create(app, 'bob')).json<CreatePlayerResponse>();
    const res = await app.inject({
      method: 'DELETE',
      url: '/players/bob/link/chesscom',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(409);
    expect(repo.rows[0]!.chesscomUsername).toBe('bob');
  });

  it('asks for older games only when told to', async () => {
    const { app, synced, older } = await setup();
    const { player, token } = await newPlayer(app, 'Ana');
    const sync = async (payload?: object) =>
      (
        await app.inject({
          method: 'POST',
          url: `/players/${player.handle}/sync`,
          headers: { authorization: `Bearer ${token}` },
          ...(payload && { payload }),
        })
      ).statusCode;
    expect([await sync(), await sync({ older: true }), await sync({ older: 'yes' })]).toEqual([
      202, 202, 400,
    ]);
    expect([synced, older]).toEqual([['p1'], ['p1']]);
  });

  it('names the player that has the username when this request cannot change it', async () => {
    const { app, repo } = await setup();
    await create(app, 'ana_k');
    const { player, token } = await newPlayer(app, 'Ana');
    const res = await link(
      app,
      player.handle,
      { source: 'chesscom', username: 'ana_k' },
      { authorization: `Bearer ${token}` },
    );
    expect(res.statusCode).toBe(409);
    expect(res.json<LinkRefused>()).toEqual({ error: 'taken', handle: 'ana_k' });
    expect(repo.merged).toEqual([]);
    expect(repo.rows).toHaveLength(2);
  });

  it('merges into the other player when the account owns it', async () => {
    const { app, repo, owned, synced, analysed, rebuilt } = await setup();
    await create(app, 'ana_k');
    const { player, token } = await newPlayer(app, 'Ana');
    owned.add('p1');
    const res = await link(
      app,
      player.handle,
      { source: 'chesscom', username: 'ana_k' },
      { authorization: `Bearer ${token}`, 'x-test-account': '1' },
    );
    expect(res.statusCode).toBe(200);
    expect(res.json<LinkPlayerResponse>()).toMatchObject({
      merged: true,
      player: { handle: 'ana_k', chesscomUsername: 'ana_k' },
    });
    expect(repo.merged).toEqual([['p2', 'p1']]);
    expect(repo.rows.map((r) => r.handle)).toEqual(['ana_k']);
    expect(synced).toEqual(['p1', 'p1']);
    expect(rebuilt).toEqual(['p1']);
    expect(analysed).toEqual(['p1']);
  });

  it('merges on a Lichess username and keeps the chess.com link', async () => {
    const { app, repo, owned } = await setup();
    const { player: other, token: otherToken } = await newPlayer(app, 'Lea');
    await link(
      app,
      other.handle,
      { source: 'lichess', username: 'lea_l' },
      { authorization: `Bearer ${otherToken}` },
    );
    await create(app, 'lea_c');
    owned.add('p1').add('p2');
    const res = await link(
      app,
      'lea_c',
      { source: 'lichess', username: 'lea_l' },
      { 'x-test-account': '1' },
    );
    expect(res.json<LinkPlayerResponse>()).toMatchObject({
      merged: true,
      player: { handle: other.handle, chesscomUsername: 'lea_c', lichessUsername: 'lea_l' },
    });
    expect(repo.merged).toEqual([['p2', 'p1']]);
  });

  it('refuses to merge players linked to different usernames on the other site', async () => {
    const { app, repo, owned } = await setup();
    await create(app, 'bob');
    repo.rows[0]!.lichessUsername = 'bob_l';
    const { player, token } = await newPlayer(app, 'Rob');
    const auth = { authorization: `Bearer ${token}`, 'x-test-account': '1' };
    await link(app, player.handle, { source: 'lichess', username: 'rob_l' }, auth);
    owned.add('p1');
    const res = await link(app, player.handle, { source: 'chesscom', username: 'bob' }, auth);
    expect(res.statusCode).toBe(409);
    expect(res.json<LinkRefused>()).toEqual({ error: 'conflict' });
    expect(repo.merged).toEqual([]);
  });
});
