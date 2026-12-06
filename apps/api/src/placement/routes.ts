import type { PlacementRepo, PlacementRow, PlayerRepo } from '@sparring/db';
import {
  initialPuzzleRating,
  PLACEMENT_QUESTIONS,
  PLACEMENT_VERSION,
  placementInputSchema,
  scorePlacement,
  type PlacementResult,
  type PlacementView,
} from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { setLevel, type AdaptiveDeps } from '../adaptive/level.js';
import { editorOf } from '../auth/editor.js';

export interface PlacementDeps {
  repo: PlacementRepo;
  players: PlayerRepo;
  /** A new check also resets the "Grows with me" level. */
  adaptive?: AdaptiveDeps | null;
}

const lastOf = (row: PlacementRow | null): PlacementView['last'] =>
  row && { result: row.result as PlacementResult, finishedAt: row.finishedAt.toISOString() };

export const placementRoutes: FastifyPluginAsync<PlacementDeps> = async (
  app,
  { repo, players, adaptive },
) => {
  app.get('/placement', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const view: PlacementView = {
      version: PLACEMENT_VERSION,
      questions: PLACEMENT_QUESTIONS,
      last: lastOf(await repo.last(playerId)),
    };
    return view;
  });

  app.post('/placement', async (request, reply) => {
    const playerId = await editorOf(players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const input = placementInputSchema.safeParse(request.body);
    const result = input.success ? scorePlacement(input.data) : null;
    if (!input.success || !result) return reply.code(400).send({ error: 'invalid answers' });
    const { rating, deviation, volatility } = initialPuzzleRating(result.puzzleRating);
    const row = await repo.save(
      playerId,
      { version: input.data.version, answers: input.data, result },
      { rating, deviation, volatility },
    );
    if (adaptive) await setLevel(adaptive, playerId, result.engineRating);
    return lastOf(row);
  });
};
