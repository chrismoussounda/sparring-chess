import type { PlayerRepo, SkillRepo } from '@sparring/db';
import {
  onlineReadiness,
  playerHandleSchema,
  SKILLS,
  type BadgesResponse,
  type ReadinessResponse,
  type SkillKey,
  type SkillLevel,
  type SkillsResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { playEstimate } from './estimate.js';

export interface SkillsDeps {
  repo: Pick<SkillRepo, 'levels' | 'badges' | 'playRating'>;
  players: PlayerRepo;
}

export const skillsRoutes: FastifyPluginAsync<SkillsDeps> = async (app, { repo, players }) => {
  async function load(request: FastifyRequest, reply: FastifyReply) {
    const handle = playerHandleSchema.safeParse((request.params as { handle: string }).handle);
    const player = handle.success ? await players.findByHandle(handle.data) : null;
    if (!player) await reply.code(404).send({ error: 'unknown player' });
    return player;
  }

  app.get('/players/:handle/skills', async (request, reply) => {
    const player = await load(request, reply);
    if (!player) return;
    const [rows, { play }] = await Promise.all([
      repo.levels(player.id),
      repo.playRating(player.id),
    ]);
    const levels = new Map(rows.map((r) => [r.skill, r.level]));
    const response: SkillsResponse = {
      skills: SKILLS.map((s) => ({
        key: s.key,
        group: s.group,
        level: (levels.get(s.key) ?? 0) as SkillLevel,
      })),
      estimate: playEstimate(play),
    };
    return response;
  });

  app.get('/players/:handle/readiness', async (request, reply) => {
    const player = await load(request, reply);
    if (!player) return;
    const [levels, { play }] = await Promise.all([
      repo.levels(player.id),
      repo.playRating(player.id),
    ]);
    const known = new Set<string>(SKILLS.map((s) => s.key));
    const response: ReadinessResponse = onlineReadiness(
      levels
        .filter((l) => known.has(l.skill))
        .map((l) => ({ key: l.skill as SkillKey, level: l.level as SkillLevel })),
      playEstimate(play),
    );
    return response;
  });

  app.get('/players/:handle/badges', async (request, reply) => {
    const player = await load(request, reply);
    if (!player) return;
    const response: BadgesResponse = {
      badges: (await repo.badges(player.id)).map((b) => ({
        key: b.key,
        earnedAt: b.earnedAt.toISOString(),
      })),
    };
    return response;
  });
};
