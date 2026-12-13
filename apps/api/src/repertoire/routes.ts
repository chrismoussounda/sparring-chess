import type { Coach } from '@sparring/coach';
import type { PlayerRepo, PositionIndex, RepertoireRepo } from '@sparring/db';
import {
  FROM_GAMES,
  cardStatus,
  fixProgress,
  fixSession,
  habitFixes,
  rebuildChanges,
  rebuildPreview,
  repertoireFromGames,
  type FixesView,
  type FixLinesView,
  coachToneSchema,
  SUPPORTED_LANGUAGES,
  type FromGamesView,
  type RebuildResult,
  bookExit,
  bookQuerySchema,
  bookSummary,
  drillAnswerSchema,
  gamesIn,
  drillCounts,
  drillGrade,
  drillQuerySchema,
  drillSession,
  lineMoves,
  positionAfter,
  positionKey,
  replyShares,
  reviewCard,
  BEGINNER_STARTERS,
  starterById,
  starterGrowth,
  starterMoves,
  starterRequestSchema,
  pgnMoves,
  repertoireColorParamsSchema,
  repertoireCoverage,
  repertoireImportSchema,
  repertoireLineSchema,
  repertoireRemoveSchema,
  unreachableMoves,
  type BookView,
  type GameBookView,
  type DrillAnswerResponse,
  type ExplorerPosition,
  type RepertoireColor,
  type RepertoireDue,
  type RepertoireImportResponse,
  type RepertoireMove,
  type RepertoireView,
  type SrsCard,
} from '@sparring/shared';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { coachFor, type OwnCoach } from '../auth/coachKey.js';
import { coachSubject } from '../coach/subject.js';
import type { LineEngine } from '../coach/gameCoach.js';
import type { LichessExplorer } from '../explorer/lichess.js';
import { LichessError } from '../lichess/queue.js';
import { editorOf } from '../auth/editor.js';
import { cardMoves, drillMoves, fixCards } from './drillMoves.js';
import { fixLines } from './fixLines.js';

export interface RepertoireDeps {
  repo: RepertoireRepo;
  players: PlayerRepo;
  explorer: LichessExplorer | null;
  positions: Pick<PositionIndex, 'openings' | 'openingGames'>;
  drillLookupMs?: number;
  /** Explains the lines after a fix; null when no engine runs. */
  coach?: { service: Coach; engine: LineEngine } | null;
  ownCoach?: OwnCoach | null;
}

const fixQuerySchema = z.object({ position: z.string().max(100) });
const fixLinesQuerySchema = fixQuerySchema.extend({
  rating: z.coerce.number().int().min(0).max(4000).optional(),
  lang: z.enum(SUPPORTED_LANGUAGES),
  tone: coachToneSchema.default('encouraging'),
  simple: z.enum(['true', 'false']).optional(),
});
/** The explorer waits behind other lookups; past this the lines come without played replies. */
const FIX_LINES_LOOKUP_MS = 5000;

const coverageQuerySchema = z.object({
  rating: z.coerce.number().int().min(0).max(4000).optional(),
});

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

const START = positionKey('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
/** Explorer lookups per drill request: the queue is one request at a time, so keep it short. */
const MAX_DRILL_LOOKUPS = 12;
// A Lichess back-off can hold the queue for a minute: drill with even replies rather than wait.
const DRILL_LOOKUP_MS = 3000;
const BOOK_GAMES = 300;
/** The latest games of a colour a repertoire is built from. */
const FROM_GAMES_LIMIT = 300;

function within<T>(promise: Promise<T | null>, ms: number): Promise<T | null> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, Math.max(0, ms), null);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/** Opponent positions with several prepared replies, nearest to the start first. */
function branchingPositions(moves: readonly RepertoireMove[]) {
  const replies = new Map<string, number>();
  for (const move of moves) {
    if (!move.own) replies.set(move.position, (replies.get(move.position) ?? 0) + 1);
  }
  const order: string[] = [];
  const seen = new Set([START]);
  let frontier = [START];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const position of frontier) {
      if ((replies.get(position) ?? 0) > 1) order.push(position);
      for (const move of moves) {
        if (move.position !== position) continue;
        const after = positionAfter(position, move.uci);
        if (!seen.has(after)) {
          seen.add(after);
          next.push(after);
        }
      }
    }
    frontier = next;
  }
  return order;
}

export const repertoireRoutes: FastifyPluginAsync<RepertoireDeps> = async (app, deps) => {
  const { repo } = deps;

  async function owner(request: FastifyRequest, reply: FastifyReply) {
    const params = repertoireColorParamsSchema.safeParse(request.params);
    if (!params.success) {
      await reply.code(404).send({ error: 'unknown repertoire' });
      return null;
    }
    const playerId = await editorOf(deps.players, request);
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

  const drilled = (playerId: string, color: RepertoireColor) => drillMoves(repo, playerId, color);

  /** Positions whose fix the drill asks in place of the habit. */
  const heldFixes = async (playerId: string, color: RepertoireColor) =>
    new Set((await drilled(playerId, color)).filter((m) => m.habit).map((m) => m.position));

  const view = async (playerId: string, color: RepertoireColor): Promise<RepertoireView> => ({
    color,
    moves: await repo.moves(playerId, color),
  });

  /** Adds moves the repertoire lacks; an own move where it already plays another is a conflict. */
  async function merge(
    playerId: string,
    color: RepertoireColor,
    moves: readonly RepertoireMove[],
  ): Promise<RepertoireImportResponse> {
    const current = await repo.moves(playerId, color);
    const known = new Set(current.map(keyOf));
    const ownAt = new Map(current.filter((m) => m.own).map((m) => [m.position, m.uci]));
    const add: RepertoireMove[] = [];
    let conflicts = 0;
    for (const move of moves) {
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
    return { added: await change(playerId, color, current, [], add), conflicts };
  }

  /** Grows a new player's beginner starters whose drilled moves all passed; the deepest step reached. */
  async function grow(playerId: string, color: RepertoireColor): Promise<number | null> {
    if ((await deps.players.findById(playerId))?.level !== 'new') return null;
    let grown: number | null = null;
    for (const id of BEGINNER_STARTERS[color]) {
      const starter = starterById(id)!;
      const next = starterGrowth(
        starter,
        await cardMoves(repo, playerId, color),
        await drilled(playerId, color),
      );
      if (next === null) continue;
      // A move the player already answers differently never merges, so the step is never reached.
      const { added } = await merge(playerId, color, starterMoves(starter, next));
      if (added > 0) grown = Math.max(grown ?? 0, next);
    }
    return grown;
  }

  app.get('/repertoire/due', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const now = new Date();
    const due: RepertoireDue = {
      white: drillCounts(await drilled(playerId, 'white'), now),
      black: drillCounts(await drilled(playerId, 'black'), now),
    };
    return due;
  });

  app.get('/repertoire/book', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const repertoire = {
      white: await repo.moves(playerId, 'white'),
      black: await repo.moves(playerId, 'black'),
    };
    const games = await deps.positions.openings({ playerId, limit: BOOK_GAMES });
    const view: BookView = {
      openings: bookSummary(
        games.flatMap((game) => {
          const exit = bookExit(game.color, game.positions, repertoire[game.color]);
          return exit ? [{ color: game.color, openingName: game.openingName, exit }] : [];
        }),
      ),
    };
    return view;
  });

  app.get('/repertoire/book/:gameId', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const params = z.object({ gameId: z.uuid() }).safeParse(request.params);
    const query = bookQuerySchema.safeParse(request.query);
    if (!params.success || !query.success) return reply.code(400).send({ error: 'invalid query' });
    const [game] = await deps.positions.openings({ gameId: params.data.gameId });
    if (!game || game.playerId !== playerId) return reply.code(404).send({ error: 'unknown game' });
    const exit = bookExit(game.color, game.positions, await repo.moves(playerId, game.color));
    let theory: GameBookView['theory'] = null;
    if (exit?.played && deps.explorer) {
      const stats = await deps.explorer
        .position({ db: 'lichess', fen: `${exit.position} 0 1`, rating: query.data.rating })
        .catch(() => null);
      if (stats) {
        const total = gamesIn(stats);
        const played = stats.moves.find((move) => move.uci === exit.played!.uci);
        const games = played ? gamesIn(played) : 0;
        theory = { games, share: total > 0 ? games / total : 0 };
      }
    }
    const view: GameBookView = { color: game.color, exit, theory };
    return view;
  });

  app.get('/repertoire/:color/drill', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const query = drillQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const { mode, rating } = query.data;
    if (mode === 'fixes') {
      return fixSession(
        who.color,
        await fixCards(repo, who.playerId, who.color),
        await drilled(who.playerId, who.color),
        new Date(),
      );
    }
    const moves = await drilled(who.playerId, who.color);
    const stats = new Map<string, ExplorerPosition>();
    const { explorer } = deps;
    if (explorer) {
      const deadline = Date.now() + (deps.drillLookupMs ?? DRILL_LOOKUP_MS);
      for (const position of branchingPositions(moves).slice(0, MAX_DRILL_LOOKUPS)) {
        const lookup = explorer
          .position({ db: 'lichess', fen: `${position} 0 1`, rating })
          .catch(() => null);
        const found = await within(lookup, deadline - Date.now());
        if (found) stats.set(position, found);
        if (Date.now() >= deadline) break;
      }
    }
    return drillSession(
      mode,
      moves,
      replyShares(moves, (position) => stats.get(position)),
      new Date(),
    );
  });

  app.post('/repertoire/:color/drill', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const body = drillAnswerSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid answer' });
    const { position, uci, result, timeMs } = body.data;
    const move = (await drilled(who.playerId, who.color)).find(
      (m) => m.own && m.position === position && m.uci === uci,
    );
    if (!move) return reply.code(404).send({ error: 'unknown move' });
    const card = reviewCard(move.card, drillGrade(result), new Date());
    const review = {
      position,
      uci,
      card,
      success: result !== 'missed',
      hints: result === 'hinted' ? 1 : 0,
      timeMs,
    };
    if (move.habit) await repo.reviewFix(who.playerId, who.color, review);
    else await repo.review(who.playerId, who.color, review);
    // The answer is saved: a failed growth is tried again on the next drill, not reported as an error.
    const grown = await grow(who.playerId, who.color).catch((err: unknown) => {
      request.log.error({ err }, 'starter growth failed');
      return null;
    });
    const answer: DrillAnswerResponse = { card, grown };
    return answer;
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
    return merge(who.playerId, who.color, pgnMoves(who.color, body.data.pgn));
  });

  app.post('/repertoire/:color/starter', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const body = starterRequestSchema.safeParse(request.body);
    const starter = body.success ? starterById(body.data.key) : undefined;
    if (!body.success || starter?.color !== who.color) {
      return reply.code(400).send({ error: 'invalid starter' });
    }
    return merge(who.playerId, who.color, starterMoves(starter, body.data.depth));
  });

  const gamesOf = (playerId: string, color: RepertoireColor) =>
    deps.positions.openingGames(playerId, color, {
      limit: FROM_GAMES_LIMIT,
      maxPlies: FROM_GAMES.maxPlies,
    });

  app.get('/repertoire/:color/from-games', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const games = await gamesOf(who.playerId, who.color);
    const built = repertoireFromGames(who.color, games);
    const view: FromGamesView = {
      games: games.length,
      own: built.own,
      preview: rebuildPreview(await repo.moves(who.playerId, who.color), built),
    };
    return view;
  });

  app.post('/repertoire/:color/from-games', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const built = repertoireFromGames(who.color, await gamesOf(who.playerId, who.color));
    const current = await repo.moves(who.playerId, who.color);
    const { remove, add } = rebuildChanges(current, built);
    const added = await change(who.playerId, who.color, current, remove, add);
    const saved = await repo.addFixes(who.playerId, who.color, habitFixes(built.own));
    const held = await heldFixes(who.playerId, who.color);
    const fixes = saved.filter((position) => held.has(position)).length;
    const result: RebuildResult = { replaced: remove.length, added, fixes };
    return result;
  });

  app.get('/repertoire/:color/fixes', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const held = await heldFixes(who.playerId, who.color);
    const plays = new Map(
      (await repo.moves(who.playerId, who.color))
        .filter((m) => m.own)
        .map((m) => [m.position, m.uci]),
    );
    // A fix the repertoire now plays stays listed to show it took; one the drill no longer reaches
    // otherwise is left out: the player chose another move, or a fix above cut it off.
    const saved = (await repo.fixes(who.playerId, who.color)).filter(
      (fix) => held.has(fix.position) || plays.get(fix.position) === fix.fix.uci,
    );
    const games = saved.length > 0 ? await gamesOf(who.playerId, who.color) : [];
    const now = new Date();
    const view: FixesView = {
      fixes: saved.map(({ card, createdAt, ...fix }) => ({
        ...fix,
        since: createdAt.toISOString(),
        progress: fixProgress(fix, createdAt, games),
        drill: held.has(fix.position) ? cardStatus((card as SrsCard | null) ?? null, now) : 'later',
      })),
    };
    return view;
  });

  app.delete('/repertoire/:color/fixes', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const query = fixQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    if (!(await repo.removeFix(who.playerId, who.color, query.data.position)))
      return reply.code(404).send({ error: 'unknown fix' });
    return reply.code(204).send();
  });

  app.get('/repertoire/:color/fixes/lines', async (request, reply) => {
    const who = await owner(request, reply);
    if (!who) return;
    const query = fixLinesQuerySchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid query' });
    const { coach, explorer } = deps;
    if (!coach) return reply.code(503).send({ error: 'engine-unavailable' });
    const { position, rating, lang, tone, simple } = query.data;
    const fix = (await repo.fixes(who.playerId, who.color)).find((f) => f.position === position);
    if (!fix) return reply.code(404).send({ error: 'unknown fix' });
    const { service } = await coachFor(request, coach.service, deps.ownCoach ?? null);
    const view: FixLinesView = await fixLines(
      fix,
      {
        engine: coach.engine,
        coach: service,
        explorer:
          explorer &&
          (async (fen) => {
            const found = await within(
              explorer.position({ db: 'lichess', fen, rating }),
              FIX_LINES_LOOKUP_MS,
            );
            if (!found) throw new Error('explorer timeout');
            return found;
          }),
      },
      {
        lang,
        tone,
        ...(simple === 'true' && { simple: true }),
        ...(rating !== undefined && { rating }),
        subject: coachSubject(request, who.playerId),
      },
    );
    return view;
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
      if (!(err instanceof LichessError)) throw err;
      return reply.code(err.status).send({ error: err.message });
    }
  });
};
