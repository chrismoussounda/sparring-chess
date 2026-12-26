import type { PlayerRepo, PositionIndex } from '@sparring/db';
import {
  playerHandleSchema,
  lichessExplorerQuerySchema,
  mastersExplorerQuerySchema,
  playerExplorerQuerySchema,
  positionKey,
  type ExplorerPosition,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply } from 'fastify';
import { LichessError, LichessNotConnected } from '../lichess/queue.js';
import type { ExplorerRequest, LichessExplorer } from './lichess.js';

export interface ExplorerDeps {
  lichess: LichessExplorer | null;
  positions: Pick<PositionIndex, 'playerMoves'>;
  players: Pick<PlayerRepo, 'findByHandle'>;
}

export const explorerRoutes: FastifyPluginAsync<ExplorerDeps> = async (app, deps) => {
  async function fromLichess(request: ExplorerRequest, reply: FastifyReply) {
    if (!deps.lichess) {
      return reply.code(503).send({ error: 'the opening explorer is not configured' });
    }
    try {
      return await deps.lichess.position(request);
    } catch (err) {
      if (!(err instanceof LichessError)) throw err;
      if (!(err instanceof LichessNotConnected)) app.log.warn({ err }, 'opening explorer failed');
      return reply.code(err.status).send({ error: err.message });
    }
  }

  app.get('/explorer/lichess', async (request, reply) => {
    const query = lichessExplorerQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    return fromLichess({ db: 'lichess', ...query.data }, reply);
  });

  app.get('/explorer/masters', async (request, reply) => {
    const query = mastersExplorerQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    return fromLichess({ db: 'masters', fen: query.data.fen }, reply);
  });

  app.get('/explorer/player', async (request, reply) => {
    const query = playerExplorerQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const handle = playerHandleSchema.safeParse(query.data.player);
    const player = handle.success ? await deps.players.findByHandle(handle.data) : null;
    if (!player) return reply.code(404).send({ error: 'unknown player' });

    const rows = await deps.positions.playerMoves(
      player.id,
      positionKey(query.data.fen),
      query.data.color,
    );
    const total = (side: 'white' | 'draws' | 'black') =>
      rows.reduce((sum, row) => sum + row[side], 0);
    const position: ExplorerPosition = {
      white: total('white'),
      draws: total('draws'),
      black: total('black'),
      opening: null,
      moves: rows.map(({ uci, san, white, draws, black }) => ({
        uci,
        san,
        white,
        draws,
        black,
        averageRating: null,
        opening: null,
      })),
    };
    return position;
  });
};
