import type { PlayerRepo, RevengeRepo } from '@sparring/db';
import { chessUsernameSchema, type RevengeOverview } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { revengeTarget } from '../play/routes.js';
import type { PitfallDeps, PitfallFinder } from './pitfalls.js';

export interface RevengeDeps {
  repo: Pick<RevengeRepo, 'candidates' | 'statusCounts'>;
  players: Pick<PlayerRepo, 'findByUsername'>;
  pitfalls?: { finder: Pick<PitfallFinder, 'forPlayer'>; rating: PitfallDeps['rating'] } | null;
}

/** Mistakes listed for the revenge picker and the player page. */
export const REVENGE_OPTIONS = 30;

const noPitfalls = (): RevengeOverview['pitfalls'] => ({
  counts: { new: 0, repeated: 0, improving: 0, fixed: 0 },
  options: [],
  scanning: false,
});

export const revengeRoutes: FastifyPluginAsync<RevengeDeps> = async (
  app,
  { repo, players, pitfalls },
) => {
  const pitfallsOf = async (playerId: string): Promise<RevengeOverview['pitfalls']> => {
    if (!pitfalls) return noPitfalls();
    try {
      const rating = await pitfalls.rating(playerId);
      if (rating === null) return noPitfalls();
      const { counts, options, scanning } = await pitfalls.finder.forPlayer(playerId, rating);
      return { counts, options, scanning };
    } catch (error) {
      app.log.warn({ err: error }, "could not read the player's pitfalls");
      return noPitfalls();
    }
  };

  app.get('/players/:username/revenge', async (request, reply) => {
    const username = chessUsernameSchema.safeParse(
      (request.params as { username: string }).username,
    );
    const player = username.success ? await players.findByUsername(username.data) : null;
    if (!player) return reply.code(404).send({ error: 'unknown player' });
    const [counts, rows, pitfallList] = await Promise.all([
      repo.statusCounts(player.id),
      repo.candidates(player.id, REVENGE_OPTIONS),
      pitfallsOf(player.id),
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
      pitfalls: pitfallList,
    };
    return overview;
  });
};
