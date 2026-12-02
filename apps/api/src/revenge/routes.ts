import type { PlayerRepo, RevengeRepo } from '@sparring/db';
import { chessUsernameSchema, type RevengeOverview } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { revengeTarget } from '../play/routes.js';

export interface RevengeDeps {
  repo: Pick<RevengeRepo, 'candidates' | 'statusCounts'>;
  players: Pick<PlayerRepo, 'findByUsername'>;
}

/** Mistakes listed for the revenge picker and the player page. */
export const REVENGE_OPTIONS = 30;

export const revengeRoutes: FastifyPluginAsync<RevengeDeps> = async (app, { repo, players }) => {
  app.get('/players/:username/revenge', async (request, reply) => {
    const username = chessUsernameSchema.safeParse(
      (request.params as { username: string }).username,
    );
    const player = username.success ? await players.findByUsername(username.data) : null;
    if (!player) return reply.code(404).send({ error: 'unknown player' });
    const [counts, rows] = await Promise.all([
      repo.statusCounts(player.id),
      repo.candidates(player.id, REVENGE_OPTIONS),
    ]);
    const now = Date.now();
    const overview: RevengeOverview = {
      counts,
      options: rows.map((row) => ({
        ...revengeTarget(row),
        status: row.status,
        timesSeen: row.timesSeen,
        due: !row.nextDueAt || row.nextDueAt.getTime() <= now,
      })),
    };
    return overview;
  });
};
