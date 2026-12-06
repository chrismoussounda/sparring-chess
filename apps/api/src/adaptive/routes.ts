import type { PlayerRepo } from '@sparring/db';
import { setAdaptiveSchema, type AdaptiveView } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { editorOf } from '../auth/editor.js';
import { currentLevel, setLevel, type AdaptiveDeps } from './level.js';

export interface AdaptiveRoutesDeps extends AdaptiveDeps {
  players: PlayerRepo;
}

export const adaptiveRoutes: FastifyPluginAsync<AdaptiveRoutesDeps> = async (app, deps) => {
  app.get('/adaptive', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const view: AdaptiveView = await currentLevel(deps, playerId);
    return view;
  });

  app.put('/adaptive', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const body = setAdaptiveSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid rating' });
    const view: AdaptiveView = (await setLevel(deps, playerId, body.data.rating)).level;
    return view;
  });
};
