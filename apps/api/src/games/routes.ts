import { createHash } from 'node:crypto';
import { gameRow, type GameRepo, type PlayerRepo, type PlayerRow } from '@sparring/db';
import {
  chessUsernameSchema,
  fromPgn,
  gamesQuerySchema,
  MAX_PGN_UPLOAD_BYTES,
  MAX_PGN_UPLOAD_GAMES,
  puzzleAttemptSchema,
  schedulePuzzle,
  splitPgn,
  uploadGamesSchema,
  type GameRecord,
  type PlayerProfile,
  type ProfileResponse,
  type UploadGamesResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { tokenPlayer } from '../players/routes.js';
import { gameDetail, listItem, puzzleView } from './views.js';

export interface GamesDeps {
  games: GameRepo;
  players: PlayerRepo;
  jobs: { analyse(playerId: string): Promise<void> };
  now?: () => Date;
}

const idSchema = z.object({ id: z.uuid() });

export const gamesRoutes: FastifyPluginAsync<GamesDeps> = async (app, deps) => {
  const { games, players, jobs } = deps;
  const now = deps.now ?? (() => new Date());

  async function byUsername(value: unknown, reply: FastifyReply): Promise<PlayerRow | null> {
    const username = chessUsernameSchema.safeParse(value);
    const player = username.success ? await players.findByUsername(username.data) : null;
    if (!player) await reply.code(404).send({ error: 'unknown player' });
    return player;
  }

  async function owner(request: FastifyRequest, reply: FastifyReply): Promise<PlayerRow | null> {
    const playerId = await tokenPlayer(players, request);
    const player = playerId ? await players.findById(playerId) : null;
    if (!player) await reply.code(401).send({ error: 'this device has no player' });
    return player;
  }

  app.get('/games', async (request, reply) => {
    const query = gamesQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const player = await byUsername(query.data.player, reply);
    if (!player) return;
    const { before, limit } = query.data;
    const rows = await games.list(player.id, {
      limit,
      ...(before && { before: new Date(before) }),
    });
    return rows.map(listItem);
  });

  app.get('/games/:id', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const game = params.success ? await games.detail(params.data.id) : null;
    if (!game) return reply.code(404).send({ error: 'unknown game' });
    return gameDetail(game);
  });

  app.post(
    '/games',
    // JSON escaping makes the body a little larger than the PGN itself.
    { bodyLimit: Math.ceil(MAX_PGN_UPLOAD_BYTES * 1.2) },
    async (request, reply) => {
      const body = uploadGamesSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid upload' });
      const player = await owner(request, reply);
      if (!player) return;

      const pgns = splitPgn(body.data.pgn);
      if (pgns.length > MAX_PGN_UPLOAD_GAMES) {
        return reply.code(413).send({ error: `at most ${MAX_PGN_UPLOAD_GAMES} games at once` });
      }
      const records = pgns
        .map((pgn) =>
          fromPgn(pgn, {
            externalId: createHash('sha256').update(pgn).digest('hex'),
            username: player.chesscomUsername,
            ...(body.data.color && { color: body.data.color }),
          }),
        )
        .filter((game): game is GameRecord => game !== null);
      const added = await games.insertGames(records.map((game) => gameRow(player.id, game)));
      if (added > 0) await jobs.analyse(player.id);
      const response: UploadGamesResponse = {
        found: pgns.length,
        added,
        skipped: pgns.length - records.length,
      };
      return response;
    },
  );

  app.get('/players/:username/profile', async (request, reply) => {
    const player = await byUsername((request.params as { username: string }).username, reply);
    if (!player) return;
    const response: ProfileResponse = {
      profile: (await games.profile(player.id)) as PlayerProfile | null,
    };
    return response;
  });

  app.get('/puzzles/next', async (request, reply) => {
    const player = await owner(request, reply);
    if (!player) return;
    const puzzle = await games.nextPuzzle(player.id, now());
    return puzzle ? puzzleView(puzzle) : reply.code(204).send();
  });

  app.post('/puzzles/:id/attempt', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = puzzleAttemptSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid attempt' });
    const player = await owner(request, reply);
    if (!player) return;
    const puzzle = params.success ? await games.puzzle(player.id, params.data.id) : null;
    if (!puzzle) return reply.code(404).send({ error: 'unknown puzzle' });

    const next = schedulePuzzle(puzzle, body.data.success, now());
    await games.recordAttempt(player.id, puzzle.id, { ...body.data, ...next });
    return { ...next, nextDueAt: next.nextDueAt.toISOString() };
  });
};
