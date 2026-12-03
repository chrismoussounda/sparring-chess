import { tablebaseQuerySchema } from '@sparring/shared';
import type { FastifyPluginAsync } from 'fastify';
import { LichessError } from '../lichess/queue.js';
import type { Tablebase } from './tablebase.js';

export interface TablebaseRoutesDeps {
  tablebase: Pick<Tablebase, 'probe'>;
}

export const tablebaseRoutes: FastifyPluginAsync<TablebaseRoutesDeps> = async (app, deps) => {
  app.get('/tablebase', async (request, reply) => {
    const query = tablebaseQuerySchema.safeParse(request.query);
    if (!query.success) {
      return reply.code(400).send({ error: query.error.issues[0]?.message ?? 'invalid query' });
    }
    try {
      return await deps.tablebase.probe(query.data.fen);
    } catch (err) {
      if (!(err instanceof LichessError)) throw err;
      app.log.warn({ err }, 'tablebase probe failed');
      return reply.code(err.status).send({ error: err.message });
    }
  });
};
