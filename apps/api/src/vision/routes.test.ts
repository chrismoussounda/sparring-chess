import type { VisionRepo, VisionScoreRow } from '@sparring/db';
import { VISION_GAME_IDS, type VisionScoreResult, type VisionView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { visionRoutes } from './routes.js';

const auth = { authorization: 'Bearer ana-token' };

function memoryVision(): VisionRepo {
  const rows = new Map<string, VisionScoreRow>();
  return {
    scores: async () => [...rows.values()],
    async record(_, game, score) {
      const old = rows.get(game);
      const row = {
        game,
        best: Math.max(old?.best ?? score, score),
        last: score,
        plays: (old?.plays ?? 0) + 1,
      };
      rows.set(game, row);
      return row;
    },
  };
}

async function setup() {
  const players = memoryPlayerRepo();
  const ana = await players.createSparring('Ana', 'ana.k7');
  await players.addToken(ana!.id, hashToken('ana-token'));
  const app = Fastify();
  await app.register(visionRoutes, { repo: memoryVision(), players });
  const post = (game: string, payload: unknown, headers: Record<string, string> = auth) =>
    app.inject({ method: 'POST', url: `/vision/${game}`, headers, payload: payload as object });
  return { app, post };
}

describe('vision routes', () => {
  it('needs a player', async () => {
    const { app, post } = await setup();
    expect((await app.inject({ url: '/vision' })).statusCode).toBe(401);
    expect((await post('find-square', { score: 3, ms: 30_000 }, {})).statusCode).toBe(401);
  });

  it('lists every game, unplayed ones without scores', async () => {
    const { app } = await setup();
    const view = (await app.inject({ url: '/vision', headers: auth })).json<VisionView>();
    expect(view.games.map((g) => g.game)).toEqual(VISION_GAME_IDS);
    expect(view.games[0]).toEqual({ game: 'find-square', best: null, last: null, plays: 0 });
  });

  it('refuses unknown games and bad scores', async () => {
    const { post } = await setup();
    expect((await post('blitz', { score: 3, ms: 30_000 })).statusCode).toBe(404);
    expect((await post('find-square', { score: -2, ms: 30_000 })).statusCode).toBe(400);
    expect((await post('find-square', { score: 3 })).statusCode).toBe(400);
    expect((await post('find-square', { score: 179, ms: 30_000 })).statusCode).toBe(400);
    expect((await post('find-square', { score: 90, ms: 30_000 })).statusCode).toBe(200);
  });

  it('keeps the best score and says when it is beaten', async () => {
    const { app, post } = await setup();
    const first = (await post('knight-route', { score: 4, ms: 60_000 })).json<VisionScoreResult>();
    expect(first).toEqual({ game: 'knight-route', best: 4, last: 4, plays: 1, newBest: true });
    const lower = (await post('knight-route', { score: 2, ms: 60_000 })).json<VisionScoreResult>();
    expect(lower).toMatchObject({ best: 4, last: 2, plays: 2, newBest: false });
    const higher = (await post('knight-route', { score: 6, ms: 60_000 })).json<VisionScoreResult>();
    expect(higher).toMatchObject({ best: 6, last: 6, plays: 3, newBest: true });
    const zero = (await post('find-square', { score: 0, ms: 30_000 })).json<VisionScoreResult>();
    expect(zero.newBest).toBe(false);

    const view = (await app.inject({ url: '/vision', headers: auth })).json<VisionView>();
    expect(view.games.find((g) => g.game === 'knight-route')).toMatchObject({ best: 6, plays: 3 });
  });
});
