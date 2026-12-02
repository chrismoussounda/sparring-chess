import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { factsSummary, type Coach } from '@sparring/coach';
import {
  gameRow,
  type GameRepo,
  type OpportunityRepo,
  type PlayerRepo,
  type PlayerRow,
} from '@sparring/db';
import {
  CHANCE_RECENT_DAYS,
  chessUsernameSchema,
  fromPgn,
  gamesQuerySchema,
  MAX_PGN_UPLOAD_BYTES,
  MAX_PGN_UPLOAD_GAMES,
  puzzleAttemptSchema,
  puzzleNextQuerySchema,
  puzzleSessionQuerySchema,
  schedulePuzzle,
  splitPgn,
  summaryRequestSchema,
  uploadGamesSchema,
  weaknessRefSchema,
  type ChancesResponse,
  type GameRecord,
  type GameSummaryResponse,
  type PlayerProfile,
  type ProfileResponse,
  type PuzzleSessionView,
  type SrsCard,
  type UploadGamesResponse,
  type WeaknessResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { tokenPlayer } from '../players/routes.js';
import {
  gameDetail,
  listItem,
  moveReport,
  chancePuzzleView,
  chanceSessionItem,
  puzzleView,
  sessionItem,
  summaryGame,
  weaknessPosition,
} from './views.js';

export interface GamesDeps {
  games: GameRepo;
  players: PlayerRepo;
  chances: Pick<
    OpportunityRepo,
    'conversion' | 'nextPuzzle' | 'puzzle' | 'recordAttempt' | 'attemptsSince' | 'waiting'
  >;
  jobs: { analyse(playerId: string): Promise<void> };
  coach?: { service: Coach; summariesPerDay: number } | null;
  now?: () => Date;
}

const idSchema = z.object({ id: z.uuid() });
const moveSchema = z.object({ id: z.uuid(), ply: z.coerce.number().int().min(1) });

const utcMidnight = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export const gamesRoutes: FastifyPluginAsync<GamesDeps> = async (app, deps) => {
  const { games, players, chances, jobs, coach } = deps;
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
    const player = game && (await players.findById(game.playerId));
    if (!game || !player) return reply.code(404).send({ error: 'unknown game' });
    return gameDetail(game, {
      player: player.chesscomUsername,
      canEdit: (await tokenPlayer(players, request)) === player.id,
    });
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

  app.post('/games/:id/summary', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = summaryRequestSchema.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid summary request' });
    const player = await owner(request, reply);
    if (!player) return;
    const game = params.success ? await games.detail(params.data.id) : null;
    if (!game || game.playerId !== player.id) {
      return reply.code(404).send({ error: 'unknown game' });
    }
    if (game.analysisStatus !== 'done') {
      return reply.code(409).send({ error: 'the game is not analysed yet' });
    }

    const { lang, tone } = body.data;
    const respond = (
      lessons: string[],
      source: 'llm' | 'facts',
      createdAt: Date,
      limited = false,
    ): GameSummaryResponse => ({
      summary: { lang, lessons, source, createdAt: createdAt.toISOString() },
      limited,
    });
    const stored = await games.summary(game.id, lang);
    if (stored) return respond(stored.lessons, 'llm', stored.createdAt);

    const facts = summaryGame(game);
    if (!coach) return respond(factsSummary(facts, lang), 'facts', now());
    if ((await games.summariesSince(player.id, utcMidnight(now()))) >= coach.summariesPerDay) {
      return respond(factsSummary(facts, lang), 'facts', now(), true);
    }
    const rating = game.myColor === 'white' ? game.whiteRating : game.blackRating;
    const summary = await coach.service.summarizeGame(facts, {
      lang,
      tone,
      subject: `player:${player.id}`,
      ...(rating && { rating }),
      ...(game.openingName && { opening: game.openingName }),
    });
    if (summary.source === 'facts') return respond(summary.lessons, 'facts', now());
    const saved = await games.saveSummary(player.id, game.id, lang, summary.lessons);
    return respond(saved.lessons, 'llm', saved.createdAt);
  });

  app.post('/games/:id/moves/:ply/comment', async (request, reply) => {
    const params = moveSchema.safeParse(request.params);
    const body = summaryRequestSchema.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid comment request' });
    const player = await owner(request, reply);
    if (!player) return;
    const game = params.success ? await games.detail(params.data.id) : null;
    if (!game || game.playerId !== player.id) {
      return reply.code(404).send({ error: 'unknown game' });
    }
    if (game.analysisStatus !== 'done') {
      return reply.code(409).send({ error: 'the game is not analysed yet' });
    }
    const report = moveReport(game, params.data!.ply);
    if (!report) return reply.code(404).send({ error: 'unknown move' });
    if (!coach) return reply.code(503).send({ error: 'coach unavailable' });

    const rating = game.myColor === 'white' ? game.whiteRating : game.blackRating;
    const options = {
      ...body.data,
      subject: `player:${player.id}`,
      ...(rating && { rating }),
      ...(game.openingName && { opening: game.openingName }),
    };
    const perspective = report.color === game.myColor ? 'player' : 'opponent';
    const stream = new PassThrough();
    let open = true;
    const close = () => {
      if (open) stream.end();
      open = false;
    };
    // A reader who moved to another ply stops listening; the model call still ends and is cached.
    reply.raw.on('close', close);
    const write = (event: object) => {
      if (open) stream.write(`${JSON.stringify(event)}\n`);
    };
    void coach.service
      .explainSteps(
        report,
        perspective,
        options,
        (text) => write({ type: 'delta', text }),
        (stage) => write({ type: 'stage', stage }),
      )
      .then((result) => write({ type: 'done', ...result }))
      .catch(() => write({ type: 'error' }))
      .finally(close);
    return reply.type('application/x-ndjson').send(stream);
  });

  app.get('/players/:username/profile', async (request, reply) => {
    const player = await byUsername((request.params as { username: string }).username, reply);
    if (!player) return;
    const response: ProfileResponse = {
      profile: (await games.profile(player.id)) as PlayerProfile | null,
    };
    return response;
  });

  app.get('/players/:username/chances', async (request, reply) => {
    const player = await byUsername((request.params as { username: string }).username, reply);
    if (!player) return;
    const since = new Date(now().getTime() - CHANCE_RECENT_DAYS * 86_400_000);
    const rows = await chances.conversion(player.id, since);
    const response: ChancesResponse = {
      themes: rows.map((r) => ({
        theme: r.theme,
        answered: r.answered,
        taken: r.taken,
        recent: { answered: r.recentAnswered, taken: r.recentTaken },
        before: { answered: r.answered - r.recentAnswered, taken: r.taken - r.recentTaken },
      })),
    };
    return response;
  });

  app.get('/players/:username/weaknesses/:kind', async (request, reply) => {
    const params = request.params as { username: string; kind: string };
    const ref = weaknessRefSchema.safeParse({ ...(request.query as object), kind: params.kind });
    if (!ref.success) return reply.code(400).send({ error: 'invalid weakness' });
    const player = await byUsername(params.username, reply);
    if (!player) return;
    const [profile, positions] = await Promise.all([
      games.profile(player.id) as Promise<PlayerProfile | null>,
      games.weaknessPositions(player.id, ref.data),
    ]);
    const response: WeaknessResponse = {
      weakness:
        profile?.weaknesses.find((w) => w.kind === ref.data.kind && w.key === ref.data.key) ?? null,
      positions: positions.map(weaknessPosition(ref.data)),
    };
    return response;
  });

  function weaknessOf(query: unknown) {
    const parsed = puzzleNextQuerySchema.safeParse(query);
    if (!parsed.success) return null;
    const { kind, key } = parsed.data;
    return { weakness: kind ? { kind, key } : undefined };
  }

  app.get('/puzzles/next', async (request, reply) => {
    const filter = weaknessOf(request.query);
    if (!filter) return reply.code(400).send({ error: 'invalid query' });
    const player = await owner(request, reply);
    if (!player) return;
    const [mistake, chance] = await Promise.all([
      games.nextPuzzle(player.id, now(), filter.weakness),
      filter.weakness ? null : chances.nextPuzzle(player.id, now()),
    ]);
    // Due reviews come before new puzzles; a missed chance, fresher, before a mistake.
    if (chance && (chance.card !== null || !mistake || mistake.card === null)) {
      return chancePuzzleView(chance);
    }
    return mistake ? puzzleView(mistake) : reply.code(204).send();
  });

  app.get('/puzzles/session', async (request, reply) => {
    const query = puzzleSessionQuerySchema.safeParse(request.query);
    const filter = weaknessOf(request.query);
    if (!query.success || !filter) return reply.code(400).send({ error: 'invalid query' });
    const player = await owner(request, reply);
    if (!player) return;
    const noChances = { review: 0, unseen: 0 };
    const [attempts, chanceAttempts, waiting, chancesWaiting] = await Promise.all([
      games.attemptsSince(player.id, query.data.since),
      chances.attemptsSince(player.id, query.data.since),
      games.puzzlesWaiting(player.id, now(), filter.weakness),
      filter.weakness ? noChances : chances.waiting(player.id, now()),
    ]);
    const response: PuzzleSessionView = {
      attempts: [...attempts.map(sessionItem), ...chanceAttempts.map(chanceSessionItem)].sort(
        (a, b) => a.at.localeCompare(b.at),
      ),
      waiting: {
        review: waiting.review + chancesWaiting.review,
        unseen: waiting.unseen + chancesWaiting.unseen,
      },
    };
    return response;
  });

  app.post('/puzzles/:id/attempt', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = puzzleAttemptSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid attempt' });
    const player = await owner(request, reply);
    if (!player) return;
    const id = params.success ? params.data.id : null;
    const mistake = id ? await games.puzzle(player.id, id) : null;
    const puzzle = mistake ?? (id ? await chances.puzzle(player.id, id) : null);
    if (!puzzle) return reply.code(404).send({ error: 'unknown puzzle' });

    const card = puzzle.card as SrsCard | null;
    const next = schedulePuzzle({ ...puzzle, card }, body.data.success, now(), body.data.hints);
    const update = { ...body.data, ...next };
    await (mistake
      ? games.recordAttempt(player.id, puzzle.id, update)
      : chances.recordAttempt(player.id, puzzle.id, update));
    return {
      status: next.status,
      timesFixed: next.timesFixed,
      nextDueAt: next.nextDueAt.toISOString(),
    };
  });
};
