import type { GameRepo, PlayerRepo, ProgressRepo } from '@sparring/db';
import {
  chessUsernameSchema,
  PROGRESS_GAMES,
  type PlayerProfile,
  type ProgressResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';

export interface ProgressDeps {
  repo: ProgressRepo;
  players: PlayerRepo;
  games: Pick<GameRepo, 'profile'>;
}

export const progressRoutes: FastifyPluginAsync<ProgressDeps> = async (app, deps) => {
  const { repo, players, games } = deps;

  app.get('/players/:username/progress', async (request, reply) => {
    const username = chessUsernameSchema.safeParse(
      (request.params as { username: string }).username,
    );
    const player = username.success ? await players.findByUsername(username.data) : null;
    if (!player) return reply.code(404).send({ error: 'unknown player' });
    const [rows, profile, puzzleRating] = await Promise.all([
      repo.games(player.id, PROGRESS_GAMES),
      games.profile(player.id) as Promise<PlayerProfile | null>,
      repo.puzzleRating(player.id),
    ]);
    const response: ProgressResponse = {
      games: rows.map((g) => ({ ...g, playedAt: g.playedAt.toISOString() })),
      openings: profile?.openings ?? [],
      timeTrouble: profile?.timeTrouble ?? null,
      puzzleRating: puzzleRating && {
        rating: Math.round(puzzleRating.rating),
        games: puzzleRating.games,
      },
    };
    return response;
  });
};
