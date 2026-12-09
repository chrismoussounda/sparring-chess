import type { PlayerRepo, SkillRepo } from '@sparring/db';
import {
  playerHandleSchema,
  SKILLS,
  type BadgesResponse,
  type SkillLevel,
  type SkillsResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';

export interface SkillsDeps {
  repo: Pick<SkillRepo, 'levels' | 'badges'>;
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
    const levels = new Map((await repo.levels(player.id)).map((r) => [r.skill, r.level]));
    const response: SkillsResponse = {
      skills: SKILLS.map((s) => ({
        key: s.key,
        group: s.group,
        level: (levels.get(s.key) ?? 0) as SkillLevel,
      })),
    };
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
