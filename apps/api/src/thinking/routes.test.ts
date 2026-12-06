import type { ThinkingRepo, ThinkingRunRow } from '@sparring/db';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { thinkingRoutes } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };
const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

async function setup() {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const runs: (ThinkingRunRow & { playerId: string })[] = [];
  const repo: ThinkingRepo = {
    record: async (playerId, run) => {
      runs.unshift({ ...run, playerId });
    },
    recentScores: async (playerId, limit) =>
      runs
        .filter((r) => r.playerId === playerId)
        .slice(0, limit)
        .map((r) => r.scores),
  };
  const app = Fastify();
  await app.register(thinkingRoutes, { repo, players });
  return { app, runs };
}

describe('thinking routes', () => {
  it('stores a run and answers with the new profile', async () => {
    const { app, runs } = await setup();
    const res = await app.inject({
      method: 'POST',
      url: '/thinking/runs',
      headers: auth,
      payload: { source: 'repeat', fen: FEN, scores: { change: 1, loose: null }, guided: true },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({
      runs: 1,
      steps: {
        change: { runs: 1, average: 1, skipped: 0 },
        loose: { runs: 1, average: 0, skipped: 1 },
      },
    });
    expect(runs).toHaveLength(1);
    const profile = await app.inject({ url: '/thinking/profile', headers: auth });
    expect(profile.json().runs).toBe(1);
  });

  it('refuses a device without a player and a bad run', async () => {
    const { app } = await setup();
    const run = { source: 'puzzle', fen: FEN, scores: {}, guided: false };
    const anon = await app.inject({ method: 'POST', url: '/thinking/runs', payload: run });
    expect(anon.statusCode).toBe(401);
    expect((await app.inject({ url: '/thinking/profile' })).statusCode).toBe(401);
    const bad = await app.inject({
      method: 'POST',
      url: '/thinking/runs',
      headers: auth,
      payload: { ...run, scores: { change: 3 } },
    });
    expect(bad.statusCode).toBe(400);
  });
});
