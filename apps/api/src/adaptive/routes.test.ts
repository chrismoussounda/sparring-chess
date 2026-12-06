import type { AdaptiveView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { memoryAdaptive } from './memory.js';
import { adaptiveRoutes } from './routes.js';

const auth = { authorization: 'Bearer ana-token' };

async function setup(placed?: number) {
  const players = memoryPlayerRepo();
  const ana = (await players.createSparring('Ana', 'ana.k7'))!;
  await players.addToken(ana.id, hashToken('ana-token'));
  const adaptive = memoryAdaptive(placed === undefined ? {} : { [ana.id]: placed });
  const app = Fastify();
  await app.register(adaptiveRoutes, { ...adaptive.deps, players });
  const get = () => app.inject({ url: '/adaptive', headers: auth });
  const put = (payload: object, headers: Record<string, string> = auth) =>
    app.inject({ method: 'PUT', url: '/adaptive', headers, payload });
  return { app, get, put, ana, ...adaptive };
}

describe('adaptive routes', () => {
  it('needs a player', async () => {
    const { app, put } = await setup();
    expect((await app.inject({ url: '/adaptive' })).statusCode).toBe(401);
    expect((await put({ rating: 800 }, {})).statusCode).toBe(401);
  });

  it('starts at the lowest level, or where the placement check put the player', async () => {
    expect((await (await setup()).get()).json<AdaptiveView>()).toEqual({
      rating: 400,
      wins: 0,
      losses: 0,
      streak: 0,
    });
    expect((await (await setup(650)).get()).json<AdaptiveView>().rating).toBe(650);
  });

  it('sets the level by hand, rounded to a step, and starts a fresh run', async () => {
    const { get, put, levels, ana } = await setup();
    levels.set(ana.id, { rating: 600, wins: 3, losses: 1, streak: 1 });
    const res = await put({ rating: 870 });
    expect(res.statusCode).toBe(200);
    expect(res.json<AdaptiveView>()).toEqual({ rating: 850, wins: 3, losses: 1, streak: 0 });
    expect((await get()).json<AdaptiveView>().rating).toBe(850);
    for (const payload of [{}, { rating: 'x' }, { rating: 10 }, { rating: 812.5 }]) {
      expect((await put(payload)).statusCode).toBe(400);
    }
  });
});
