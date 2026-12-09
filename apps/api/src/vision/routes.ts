import type { PlayerRepo, VisionRepo, VisionScoreRow } from '@sparring/db';
import {
  isVisionGame,
  VISION_GAME_IDS,
  plausibleVisionScore,
  visionScoreSchema,
  type VisionGameId,
  type VisionGameView,
  type VisionScoreResult,
  type VisionView,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { editorOf } from '../auth/editor.js';

export interface VisionDeps {
  repo: VisionRepo;
  players: PlayerRepo;
}

const gameView = (game: VisionGameId, row: VisionScoreRow | undefined): VisionGameView => ({
  game,
  best: row?.best ?? null,
  last: row?.last ?? null,
  plays: row?.plays ?? 0,
});

export const visionRoutes: FastifyPluginAsync<VisionDeps> = async (app, { repo, players }) => {
  app.get('/vision', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const rows = new Map((await repo.scores(playerId)).map((r) => [r.game, r]));
    const view: VisionView = {
      games: VISION_GAME_IDS.map((game) => gameView(game, rows.get(game))),
    };
    return view;
  });

  app.post('/vision/:game', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const { game } = request.params as { game: string };
    if (!isVisionGame(game)) return reply.code(404).send({ error: 'unknown game' });
    const input = visionScoreSchema.safeParse(request.body);
    if (!input.success || !plausibleVisionScore(game, input.data.score)) {
      return reply.code(400).send({ error: 'invalid score' });
    }
    const before = (await repo.scores(playerId)).find((r) => r.game === game);
    const row = await repo.record(playerId, game, input.data.score);
    const result: VisionScoreResult = {
      ...gameView(game, row),
      newBest: input.data.score > 0 && input.data.score > (before?.best ?? 0),
    };
    return result;
  });
};
