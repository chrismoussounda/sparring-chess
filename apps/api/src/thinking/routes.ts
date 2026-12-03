import type { PlayerRepo, ThinkingRepo } from '@sparring/db';
import { PROFILE_RUNS, thinkingProfile, thinkingRunSchema } from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { tokenPlayer } from '../players/routes.js';

export interface ThinkingDeps {
  repo: ThinkingRepo;
  players: PlayerRepo;
}

export const thinkingRoutes: FastifyPluginAsync<ThinkingDeps> = async (app, { repo, players }) => {
  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const playerId = await tokenPlayer(players, request);
    if (!playerId) await reply.code(401).send({ error: 'this device has no player' });
    return playerId;
  }

  app.post('/thinking/runs', { bodyLimit: 4096 }, async (request, reply) => {
    const run = thinkingRunSchema.safeParse(request.body);
    if (!run.success) return reply.code(400).send({ error: 'bad run' });
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    await repo.record(playerId, run.data);
    return reply.code(201).send(thinkingProfile(await repo.recentScores(playerId, PROFILE_RUNS)));
  });

  app.get('/thinking/profile', async (request, reply) => {
    const playerId = await owner(request, reply);
    if (!playerId) return reply;
    return thinkingProfile(await repo.recentScores(playerId, PROFILE_RUNS));
  });
};
