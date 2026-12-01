import { RateLimited } from '@sparring/import';
import type { CreatePlayerResponse, PlayerView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { memoryPlayerRepo } from './repo.js';
import { playersRoutes } from './routes.js';

async function setup(chesscomExists: (u: string) => Promise<boolean> = async () => true) {
  const repo = memoryPlayerRepo();
  const synced: string[] = [];
  const app = Fastify();
  await app.register(playersRoutes, {
    repo,
    jobs: { sync: async (id) => void synced.push(id) },
    chesscomExists,
  });
  return { app, repo, synced };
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
    expect(body.player).toMatchObject({ username: 'mchris105', canEdit: true });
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
});

describe('player changes', () => {
  it('only the device with the token can change or delete', async () => {
    const { app, repo, synced } = await setup();
    const { token } = (await create(app, 'bob')).json<CreatePlayerResponse>();
    const auth = { authorization: `Bearer ${token}` };

    const view = await app.inject({ method: 'GET', url: '/players/BOB' });
    expect(view.json<PlayerView>()).toMatchObject({ username: 'bob', canEdit: false });

    const patch = {
      method: 'PATCH' as const,
      url: '/players/bob',
      payload: { lichessUsername: 'Bob_L' },
    };
    expect((await app.inject(patch)).statusCode).toBe(403);
    const patched = await app.inject({ ...patch, headers: auth });
    expect(patched.json<PlayerView>().lichessUsername).toBe('bob_l');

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
});
