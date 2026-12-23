import type { PlayerRepo } from '@sparring/db';
import { campTurnRequestSchema } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { editorOf } from '../auth/editor.js';
import { campTurn, IllegalCampMoves, type CampDeps } from './turn.js';

export interface CampRoutesDeps extends CampDeps {
  players: PlayerRepo;
}

export const campRoutes: FastifyPluginAsync<CampRoutesDeps> = async (app, deps) => {
  // Each turn runs the engine twice: only known players start one.
  app.post('/camp/turn', { bodyLimit: 8192 }, async (request, reply) => {
    const body = campTurnRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid camp turn' });
    if (!(await editorOf(deps.players, request))) {
      return reply.code(401).send({ error: 'this device has no player' });
    }
    try {
      return await campTurn(deps, body.data);
    } catch (error) {
      if (error instanceof IllegalCampMoves) return reply.code(400).send({ error: 'illegal move' });
      throw error;
    }
  });
};
