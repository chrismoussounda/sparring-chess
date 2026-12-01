import type { PlayerRepo, RepertoireRepo } from '@sparring/db';
import {
  lineMoves,
  pgnMoves,
  repertoireColorParamsSchema,
  repertoireCoverage,
  repertoireImportSchema,
  repertoireLineSchema,
  repertoireRemoveSchema,
  unreachableMoves,
  type RepertoireColor,
  type RepertoireImportResponse,
  type RepertoireMove,
  type RepertoireView,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ExplorerError, type LichessExplorer } from '../explorer/lichess.js';
import { tokenPlayer } from '../players/routes.js';

export interface RepertoireDeps {
  repo: RepertoireRepo;
  players: PlayerRepo;
  explorer: LichessExplorer | null;
}

const coverageQuerySchema = z.object({
  rating: z.coerce.number().int().min(0).max(4000).optional(),
});

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

export const repertoireRoutes: FastifyPluginAsync<RepertoireDeps> = async (app, deps) => {
  const { repo } = deps;

  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const params = repertoireColorParamsSchema.safeParse(request.params);
    if (!params.success) {
      await reply.code(404).send({ error: 'unknown repertoire' });
      return null;
    }
    const playerId = await tokenPlayer(deps.players, request);
    if (!playerId) {
      await reply.code(401).send({ error: 'this device has no player' });
      return null;
    }
    return { playerId, color: params.data.color };
  }

  /** Applies a change and drops whatever it cut off from the start position. */
  async function change(
    playerId: string,
    color: RepertoireColor,
    current: RepertoireMove[],
    remove: RepertoireMove[],
    add: RepertoireMove[],
  ) {
    const removed = new Set(remove.map(keyOf));
    const next = [...current.filter((move) => !removed.has(keyOf(move))), ...add];
    const cut = new Set(unreachableMoves(next).map(keyOf));
    return repo.change(playerId, color, {
      remove: [...remove, ...current.filter((move) => cut.has(keyOf(move)))],
      add: add.filter((move) => !cut.has(keyOf(move))),
    });
  }

  const view = async (playerId: string, color: RepertoireColor): Promise<RepertoireView> => ({
    color,
    moves: await repo.moves(playerId, color),
  });

  app.get('/repertoire/:color', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    return view(who.playerId, who.color);
  });

  app.post('/repertoire/:color/lines', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const body = repertoireLineSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid line' });
    const line = lineMoves(who.color, body.data.moves);
    if (!line) return reply.code(400).send({ error: 'illegal line' });

    const current = await repo.moves(who.playerId, who.color);
    const known = new Set(current.map(keyOf));
    const replaced = current.filter(
      (move) =>
        move.own && line.some((m) => m.own && m.position === move.position && m.uci !== move.uci),
    );
    if (replaced.length > 0 && !body.data.replace) {
      return reply.code(409).send({ error: 'the repertoire plays another move', replaced });
    }
    await change(
      who.playerId,
      who.color,
      current,
      replaced,
      line.filter((move) => !known.has(keyOf(move))),
    );
    return view(who.playerId, who.color);
  });

  app.delete('/repertoire/:color/moves', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const query = repertoireRemoveSchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid move' });
    const current = await repo.moves(who.playerId, who.color);
    const target = current.find((move) => keyOf(move) === keyOf(query.data));
    if (!target) return reply.code(404).send({ error: 'unknown move' });
    await change(who.playerId, who.color, current, [target], []);
    return view(who.playerId, who.color);
  });

  app.post('/repertoire/:color/import', { bodyLimit: 1024 * 1024 }, async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const body = repertoireImportSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid PGN' });
    const current = await repo.moves(who.playerId, who.color);
    const known = new Set(current.map(keyOf));
    const ownAt = new Map(current.filter((m) => m.own).map((m) => [m.position, m.uci]));
    const add: RepertoireMove[] = [];
    let conflicts = 0;
    for (const move of pgnMoves(who.color, body.data.pgn)) {
      if (known.has(keyOf(move))) continue;
      if (move.own) {
        if (ownAt.has(move.position)) {
          conflicts += 1;
          continue;
        }
        ownAt.set(move.position, move.uci);
      }
      add.push(move);
    }
    const added = await change(who.playerId, who.color, current, [], add);
    const result: RepertoireImportResponse = { added, conflicts };
    return result;
  });

  app.get('/repertoire/:color/coverage', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const query = coverageQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const { explorer } = deps;
    if (!explorer) return reply.code(503).send({ error: 'the opening explorer is not configured' });
    const moves = await repo.moves(who.playerId, who.color);
    try {
      return await repertoireCoverage(who.color, moves, (position) =>
        explorer.position({ db: 'lichess', fen: `${position} 0 1`, rating: query.data.rating }),
      );
    } catch (err) {
      if (!(err instanceof ExplorerError)) throw err;
      return reply.code(err.status).send({ error: err.message });
    }
  });
};
