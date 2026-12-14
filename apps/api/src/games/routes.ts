import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import {
  factsComment,
  factsSummary,
  threeFacts,
  threeMistakes,
  type Coach,
  type ThreeSentence,
} from '@sparring/coach';
import {
  gameRow,
  type GameRepo,
  type LichessTrainingRepo,
  type OpportunityRepo,
  type PlayerRepo,
  type PlayerRow,
  type SkillRepo,
  type TrainingRepo,
} from '@sparring/db';
import {
  CHANCE_RECENT_DAYS,
  playerHandleSchema,
  fromPgn,
  gameMilestones,
  gamesQuerySchema,
  initialPuzzleRating,
  isError,
  isPuzzleTheme,
  MIN_STORED_PLIES,
  offlineGameRecord,
  offlineGameSchema,
  OFFLINE_GAME_MAX_AGE_DAYS,
  playerResult,
  pickTheme,
  puzzleMilestones,
  withTopPuzzleBadge,
  PUZZLE_RATING_WINDOW,
  ratePuzzle,
  themeWeights,
  MAX_PGN_UPLOAD_BYTES,
  MAX_PGN_UPLOAD_GAMES,
  puzzleAttemptSchema,
  puzzleNextQuerySchema,
  puzzleSessionQuerySchema,
  schedulePuzzle,
  splitPgn,
  summaryRequestSchema,
  threeLink,
  commentRequestSchema,
  uploadGamesSchema,
  weaknessRefSchema,
  type ChancesResponse,
  type GameRecord,
  type GameSummaryResponse,
  type MoveCommentView,
  type MoveCommentsResponse,
  type OfflineGameResponse,
  type PlayerProfile,
  type ProfileResponse,
  type PuzzleRating,
  type PuzzleSessionView,
  type PuzzleTheme,
  type SrsCard,
  type ThreeThingsResponse,
  type UploadGamesResponse,
  type WeaknessResponse,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { lichessRating } from '../players/rating.js';
import { coachFor, type OwnCoach } from '../auth/coachKey.js';
import { editorOf } from '../auth/editor.js';
import {
  gameDetail,
  listItem,
  moveReport,
  chancePuzzleView,
  chanceSessionItem,
  lichessPuzzleView,
  lichessSessionItem,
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
  /** Lichess puzzles mixed into the player's own; none when the table is not there. */
  lichess?: LichessTrainingRepo | null;
  jobs: { analyse(playerId: string): Promise<void>; skills?(playerId: string): Promise<void> };
  /** Where games played offline count toward the streak. */
  training?: Pick<TrainingRepo, 'recordBotGame'> | null;
  badges?: Pick<SkillRepo, 'addBadges'> | null;
  coach?: { service: Coach; summariesPerDay: number; threesPerDay: number } | null;
  ownCoach?: OwnCoach | null;
  now?: () => Date;
}

const idSchema = z.object({ id: z.uuid() });
const lichessIdSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9]{5,8}$/) });
// When no puzzle of the theme is near the player's rating, look this far before dropping the theme.
const WIDE_WINDOW = 500;
const moveSchema = z.object({ id: z.uuid(), ply: z.coerce.number().int().min(1) });

// A first look at a game asks for all its comments at once; a few at a time keeps the model calm.
const COMMENT_CONCURRENCY = 3;

async function inPool<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

const utcMidnight = (date: Date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

export const gamesRoutes: FastifyPluginAsync<GamesDeps> = async (app, deps) => {
  const { games, players, chances, lichess, jobs, coach, ownCoach } = deps;
  const now = deps.now ?? (() => new Date());

  async function award(playerId: string, keys: string[]) {
    if (!deps.badges || keys.length === 0) return [];
    try {
      const earned = await deps.badges.addBadges(playerId, keys);
      return earned.map((b) => ({ key: b.key, earnedAt: b.earnedAt.toISOString() }));
    } catch (err) {
      app.log.warn({ err }, 'milestones not recorded');
      return [];
    }
  }

  async function byHandle(value: unknown, reply: FastifyReply): Promise<PlayerRow | null> {
    const handle = playerHandleSchema.safeParse(value);
    const player = handle.success ? await players.findByHandle(handle.data) : null;
    if (!player) await reply.code(404).send({ error: 'unknown player' });
    return player;
  }

  async function owner(request: FastifyRequest, reply: FastifyReply): Promise<PlayerRow | null> {
    const playerId = await editorOf(players, request);
    const player = playerId ? await players.findById(playerId) : null;
    if (!player) await reply.code(401).send({ error: 'this device has no player' });
    return player;
  }

  app.get('/games', async (request, reply) => {
    const query = gamesQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const player = await byHandle(query.data.player, reply);
    if (!player) return;
    const { before, limit, source } = query.data;
    const rows = await games.list(player.id, {
      limit,
      ...(before && { before: new Date(before) }),
      ...(source && { source }),
    });
    return rows.map(listItem);
  });

  app.get('/games/:id', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const game = params.success ? await games.detail(params.data.id) : null;
    const player = game && (await players.findById(game.playerId));
    if (!game || !player) return reply.code(404).send({ error: 'unknown game' });
    const canEdit = !!(await editorOf(players, request, player.id));
    // What the player thought during the game is theirs: a shared link shows the moves only.
    return gameDetail(
      game,
      { player: player.handle, playerName: player.displayName, canEdit },
      canEdit ? await games.reasons(game.id) : [],
    );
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
            username: player.chesscomUsername ?? player.lichessUsername ?? player.displayName,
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

  app.post('/games/:id/analyse', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const game = params.success ? await games.detail(params.data.id) : null;
    if (!game) return reply.code(404).send({ error: 'unknown game' });
    if (!(await editorOf(players, request, game.playerId))) {
      return reply.code(403).send({ error: 'not your game' });
    }
    const queued = await games.retryFailed(game.playerId, game.id);
    if (queued > 0) await jobs.analyse(game.playerId);
    return { queued };
  });

  app.post('/players/:handle/analyse', async (request, reply) => {
    const player = await byHandle((request.params as { handle: string }).handle, reply);
    if (!player) return;
    if (!(await editorOf(players, request, player.id))) {
      return reply.code(403).send({ error: 'not your player' });
    }
    const queued = await games.retryFailed(player.id);
    if (queued > 0) await jobs.analyse(player.id);
    return { queued };
  });

  app.post('/games/offline', async (request, reply) => {
    const body = offlineGameSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid game' });
    const player = await owner(request, reply);
    if (!player) return;
    // A device clock ahead of the server's moves the whole game back, keeping its length.
    const ahead = Math.max(0, Date.parse(body.data.endedAt) - now().getTime());
    const startedAt = new Date(Date.parse(body.data.startedAt) - ahead);
    const endedAt = new Date(Date.parse(body.data.endedAt) - ahead);
    const game = {
      ...body.data,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    };
    const oldest = now().getTime() - OFFLINE_GAME_MAX_AGE_DAYS * 86_400_000;
    if (endedAt.getTime() < oldest || startedAt > endedAt) {
      return reply.code(400).send({ error: 'invalid game' });
    }
    const record = offlineGameRecord(game, player.displayName);
    if (!record) return reply.code(400).send({ error: 'invalid game' });

    const plies = game.moves.length - game.setupPlies;
    await deps.training?.recordBotGame(
      player.id,
      {
        sessionId: game.id,
        result: playerResult(game.over, game.color),
        reason: game.over.reason,
        plies,
        revenge: false,
        opportunity: false,
        imitate: false,
        endedAt,
      },
      { replace: true },
    );
    // The server may already hold this game, cut short when the device lost the connection.
    const added =
      plies >= MIN_STORED_PLIES ? await games.replaceGame(gameRow(player.id, record)) : false;
    if (added) await jobs.analyse(player.id);
    const badges =
      plies >= MIN_STORED_PLIES
        ? await award(
            player.id,
            gameMilestones({
              won: playerResult(game.over, game.color) === 'win',
              reason: game.over.reason,
              // The device states the engine's level and could take moves back: no win badge.
              engineRating: null,
            }),
          )
        : [];
    const response: OfflineGameResponse = { added, badges };
    return response;
  });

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

    const facts = summaryGame(game, await games.reasons(game.id));
    if (!coach) return respond(factsSummary(facts, lang), 'facts', now());
    const { service, own } = await coachFor(request, coach.service, ownCoach);
    if (
      !own &&
      (await games.summariesSince(player.id, utcMidnight(now()))) >= coach.summariesPerDay
    ) {
      return respond(factsSummary(facts, lang), 'facts', now(), true);
    }
    const rating = game.myColor === 'white' ? game.whiteRating : game.blackRating;
    const summary = await service.summarizeGame(facts, {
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

  app.get('/games/:id/three', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const query = summaryRequestSchema.safeParse(request.query ?? {});
    if (!query.success) return reply.code(400).send({ error: 'invalid three things request' });
    const player = await owner(request, reply);
    if (!player) return;
    // The play screen knows its game by the session id the server stored it under.
    const id = params.success
      ? ((await games.appGame(player.id, params.data.id)) ?? params.data.id)
      : null;
    const game = id ? await games.detail(id) : null;
    if (!game || game.playerId !== player.id) {
      return reply.code(404).send({ error: 'unknown game' });
    }
    if (game.analysisStatus === 'failed') {
      return reply.code(409).send({ error: 'the analysis failed' });
    }
    if (game.analysisStatus !== 'done') {
      const pending: ThreeThingsResponse = { status: 'pending', gameId: game.id };
      return pending;
    }

    const { lang, tone } = query.data;
    const facts = summaryGame(game, await games.reasons(game.id));
    const mistakes = threeMistakes(facts);
    const respond = (
      things: readonly ThreeSentence[],
      source: 'llm' | 'facts',
      createdAt: Date,
      limited = false,
    ): ThreeThingsResponse => ({
      status: 'ready',
      gameId: game.id,
      three: {
        lang,
        things: things.map((thing) => ({
          ...thing,
          link: threeLink(
            mistakes.find((m) => m.ply === thing.ply) ?? {
              ...thing,
              missedMotifs: [],
              allowedMotifs: [],
            },
          ),
        })),
        source,
        createdAt: createdAt.toISOString(),
      },
      limited,
    });
    const stored = await games.three(game.id, lang);
    // The model already failed on this game today: facts until tomorrow, not another deep call.
    if (stored?.source === 'facts' && stored.createdAt >= utcMidnight(now())) {
      return respond(threeFacts(facts, lang), 'facts', now());
    }
    if (stored?.source === 'llm' && stored.lessons.length === mistakes.length) {
      const things = mistakes.map((m, i) => ({ ply: m.ply, text: stored.lessons[i]! }));
      return respond(things, 'llm', stored.createdAt);
    }
    if (!coach || mistakes.length === 0) return respond(threeFacts(facts, lang), 'facts', now());
    const { service, own } = await coachFor(request, coach.service, ownCoach);
    if (!own && (await games.threesSince(player.id, utcMidnight(now()))) >= coach.threesPerDay) {
      return respond(threeFacts(facts, lang), 'facts', now(), true);
    }
    const rating = game.myColor === 'white' ? game.whiteRating : game.blackRating;
    const three = await service.threeThings(facts, {
      lang,
      tone,
      subject: `player:${player.id}`,
      ...(rating && { rating }),
      ...(game.openingName && { opening: game.openingName }),
    });
    if (three.source === 'facts') {
      await games.saveThree(game.id, lang, [], 'facts');
      return respond(three.things, 'facts', now());
    }
    const saved = await games.saveThree(
      game.id,
      lang,
      three.things.map((t) => t.text),
    );
    return respond(three.things, 'llm', saved.createdAt);
  });

  app.post('/games/:id/comments', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const body = commentRequestSchema.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid comment request' });
    const player = await owner(request, reply);
    if (!player) return;
    const game = params.success ? await games.detail(params.data.id) : null;
    if (!game || game.playerId !== player.id || !game.firstOnline) {
      return reply.code(404).send({ error: 'unknown game' });
    }
    if (game.analysisStatus !== 'done') {
      return reply.code(409).send({ error: 'the game is not analysed yet' });
    }

    const { lang, tone, simple } = body.data;
    const voice = { lang, style: simple ? `${tone}-simple` : tone };
    const mistakes = game.analyses.flatMap(({ ply }) => {
      const report = moveReport(game, ply);
      return report?.color === game.myColor && isError(report.classification.class)
        ? [{ ply, report }]
        : [];
    });
    const stored = new Map(
      (await games.comments(game.id, lang, voice.style)).map((c) => [c.ply, c.text]),
    );
    const service = coach && (await coachFor(request, coach.service, ownCoach)).service;
    const rating = game.myColor === 'white' ? game.whiteRating : game.blackRating;
    const options = {
      ...body.data,
      subject: `player:${player.id}`,
      ...(rating && { rating }),
      ...(game.openingName && { opening: game.openingName }),
    };
    const comments = await inPool(
      mistakes,
      COMMENT_CONCURRENCY,
      async ({ ply, report }): Promise<MoveCommentView> => {
        const saved = stored.get(ply);
        if (saved) return { ply, text: saved, source: 'coach' };
        const result = service
          ? await service.commentMove(report, 'player', options).catch(() => null)
          : null;
        if (!result || result.source === 'facts') {
          return { ply, text: result?.text ?? factsComment(report, lang), source: 'facts' };
        }
        // Written and paid for: a failed save only means it is written again next time.
        await games
          .saveComment(player.id, game.id, ply, voice, result.text)
          .catch((err: unknown) => app.log.warn({ err }, 'move comment not saved'));
        return { ply, text: result.text, source: 'coach' };
      },
    );
    const response: MoveCommentsResponse = {
      comments,
      limited: !!service && comments.some((c) => c.source === 'facts'),
    };
    return response;
  });

  app.post('/games/:id/moves/:ply/comment', async (request, reply) => {
    const params = moveSchema.safeParse(request.params);
    const body = commentRequestSchema.safeParse(request.body ?? {});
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
    const { service } = await coachFor(request, coach.service, ownCoach);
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
    void service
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

  app.get('/players/:handle/profile', async (request, reply) => {
    const player = await byHandle((request.params as { handle: string }).handle, reply);
    if (!player) return;
    const response: ProfileResponse = {
      profile: (await games.profile(player.id)) as PlayerProfile | null,
    };
    return response;
  });

  app.get('/players/:handle/chances', async (request, reply) => {
    const player = await byHandle((request.params as { handle: string }).handle, reply);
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

  app.get('/players/:handle/weaknesses/:kind', async (request, reply) => {
    const params = request.params as { handle: string; kind: string };
    const ref = weaknessRefSchema.safeParse({ ...(request.query as object), kind: params.kind });
    if (!ref.success) return reply.code(400).send({ error: 'invalid weakness' });
    const player = await byHandle(params.handle, reply);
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

  function filterOf(query: unknown) {
    const parsed = puzzleNextQuerySchema.safeParse(query);
    if (!parsed.success) return null;
    const { kind, key, theme } = parsed.data;
    const weakness = kind ? { kind, key } : undefined;
    // A focus on an idea or an endgame goes on with Lichess puzzles of that theme.
    const focusTheme =
      weakness && (kind === 'idea' || kind === 'endgame') && isPuzzleTheme(key) ? key : undefined;
    return { weakness, theme, lichessTheme: theme ?? focusTheme };
  }

  async function puzzleRating(playerId: string): Promise<PuzzleRating> {
    return (
      (await lichess?.rating(playerId)) ??
      initialPuzzleRating(lichessRating(await games.playerRating(playerId, null)))
    );
  }

  async function newLichessPuzzle(playerId: string, rating: number, theme?: PuzzleTheme) {
    if (!lichess) return null;
    const around = (window: number, theme?: string) => {
      const min = Math.round(rating - window);
      const max = Math.round(rating + window);
      return lichess.pick(playerId, {
        min,
        max,
        start: min + Math.floor(Math.random() * (max - min)),
        ...(theme && { theme }),
      });
    };
    return (
      (await around(PUZZLE_RATING_WINDOW, theme)) ??
      (theme ? await around(WIDE_WINDOW, theme) : null) ??
      (theme ? await around(PUZZLE_RATING_WINDOW) : null)
    );
  }

  app.get('/puzzles/next', async (request, reply) => {
    const filter = filterOf(request.query);
    if (!filter) return reply.code(400).send({ error: 'invalid query' });
    const player = await owner(request, reply);
    if (!player) return;
    const theme = filter.lichessTheme;
    const newLichess = async () => {
      const rating = (await puzzleRating(player.id)).rating;
      const profile = theme ? null : ((await games.profile(player.id)) as PlayerProfile | null);
      const chosen = theme ?? pickTheme(themeWeights(profile?.weaknesses ?? [])) ?? undefined;
      const row = await newLichessPuzzle(player.id, rating, chosen);
      return row && lichessPuzzleView(row, rating);
    };
    const dueLichess = async () => {
      const row = lichess && (await lichess.due(player.id, now(), theme));
      return row && lichessPuzzleView(row, (await puzzleRating(player.id)).rating);
    };
    const none = () => reply.code(204).send();
    if (filter.theme) return (await dueLichess()) ?? (await newLichess()) ?? none();

    const [mistake, chance] = await Promise.all([
      games.nextPuzzle(player.id, now(), filter.weakness),
      filter.weakness ? null : chances.nextPuzzle(player.id, now()),
    ]);
    // Due reviews come before new puzzles; a missed chance, fresher, before a mistake.
    const useChance = chance && (chance.card !== null || !mistake || mistake.card === null);
    const own = useChance ? chancePuzzleView(chance) : mistake && puzzleView(mistake);
    if ((useChance ? chance : mistake)?.card) return own;
    const lichessOn = !!lichess && (!filter.weakness || !!theme);
    if (!lichessOn) return own ?? none();
    const due = await dueLichess();
    if (due) return due;
    // In a focus the player's own puzzles come first; otherwise new ones alternate with Lichess.
    if (own && (filter.weakness || (await lichess!.lastSource(player.id)) === 'lichess')) {
      return own;
    }
    return (await newLichess()) ?? own ?? none();
  });

  app.get('/puzzles/session', async (request, reply) => {
    const query = puzzleSessionQuerySchema.safeParse(request.query);
    const filter = filterOf(request.query);
    if (!query.success || !filter) return reply.code(400).send({ error: 'invalid query' });
    const player = await owner(request, reply);
    if (!player) return;
    const noChances = { review: 0, unseen: 0 };
    const own = !filter.theme;
    const [attempts, chanceAttempts, lichessAttempts, waiting, chancesWaiting, lichessDue] =
      await Promise.all([
        games.attemptsSince(player.id, query.data.since),
        chances.attemptsSince(player.id, query.data.since),
        lichess ? lichess.attemptsSince(player.id, query.data.since) : [],
        own ? games.puzzlesWaiting(player.id, now(), filter.weakness) : noChances,
        own && !filter.weakness ? chances.waiting(player.id, now()) : noChances,
        lichess && (!filter.weakness || filter.lichessTheme)
          ? lichess.dueCount(player.id, now(), filter.lichessTheme)
          : 0,
      ]);
    const response: PuzzleSessionView = {
      attempts: [
        ...attempts.map(sessionItem),
        ...chanceAttempts.map(chanceSessionItem),
        ...lichessAttempts.map(lichessSessionItem),
      ].sort((a, b) => a.at.localeCompare(b.at)),
      waiting: {
        review: waiting.review + chancesWaiting.review + lichessDue,
        unseen: waiting.unseen + chancesWaiting.unseen,
      },
      lichess: !!lichess && (!filter.weakness || !!filter.lichessTheme),
    };
    return response;
  });

  app.get('/puzzles/:id', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const lichessId = lichessIdSchema.safeParse(request.params);
    const unknown = () => reply.code(404).send({ error: 'unknown puzzle' });
    if (!params.success && !lichessId.success) return unknown();
    const player = await owner(request, reply);
    if (!player) return;
    if (params.success) {
      const mistake = await games.puzzle(player.id, params.data.id);
      if (mistake) return puzzleView(mistake);
      const chance = await chances.puzzle(player.id, params.data.id);
      return chance ? chancePuzzleView(chance) : unknown();
    }
    const row =
      lichess && lichessId.success && (await lichess.puzzle(player.id, lichessId.data.id));
    return row ? lichessPuzzleView(row, (await puzzleRating(player.id)).rating) : unknown();
  });

  app.post('/puzzles/:id/attempt', async (request, reply) => {
    const params = idSchema.safeParse(request.params);
    const lichessId = lichessIdSchema.safeParse(request.params);
    const body = puzzleAttemptSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid attempt' });
    const player = await owner(request, reply);
    if (!player) return;
    if (!params.success && lichessId.success && lichess) {
      return lichessAttempt(player.id, lichessId.data.id, body.data, reply);
    }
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

  async function lichessAttempt(
    playerId: string,
    id: string,
    attempt: z.output<typeof puzzleAttemptSchema>,
    reply: FastifyReply,
  ) {
    const puzzle = await lichess!.puzzle(playerId, id);
    if (!puzzle) return reply.code(404).send({ error: 'unknown puzzle' });
    const before = await puzzleRating(playerId);
    const first = puzzle.timesSeen === 0;
    // Like Lichess, only the first try is rated, and a hint counts as seeing the solution.
    const clean = attempt.success && attempt.hints === 0;
    const rating = first
      ? ratePuzzle(before, { rating: puzzle.rating, deviation: puzzle.ratingDeviation }, clean)
      : before;
    // A puzzle solved cleanly on the first try does not come back.
    const next =
      first && clean
        ? { status: 'new' as const, timesFixed: 0, card: null, nextDueAt: null }
        : schedulePuzzle(
            { ...puzzle, card: puzzle.card as SrsCard | null },
            attempt.success,
            now(),
            attempt.hints,
          );
    await lichess!.recordAttempt(playerId, id, { ...attempt, ...next, rating });
    // The attempt is saved: a skill map not queued must not report it failed.
    await jobs
      .skills?.(playerId)
      .catch((err: unknown) => app.log.warn({ err }, 'skill map not queued'));
    const badges = first ? withTopPuzzleBadge(await award(playerId, puzzleMilestones(rating))) : [];
    return {
      status: next.status,
      timesFixed: next.timesFixed,
      nextDueAt: next.nextDueAt?.toISOString() ?? null,
      rating: { before: Math.round(before.rating), after: Math.round(rating.rating) },
      badges,
    };
  }
};
