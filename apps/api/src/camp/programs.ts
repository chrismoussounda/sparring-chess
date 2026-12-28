import type {
  CampProgramRepo,
  CampProgramRow,
  PlayerRepo,
  PositionIndex,
  RepertoireRepo,
  ThrownWinRow,
} from '@sparring/db';
import {
  CAMP_STAGES,
  FROM_GAMES,
  OPENINGS,
  REPERTOIRE_COLORS,
  campAdoptSchema,
  campAdoption,
  campDecideSchema,
  campGameResultSchema,
  campGameStageSchema,
  campProgramRequestSchema,
  campProgress,
  campScale,
  drillCounts,
  ideaAt,
  openingById,
  openingRoot,
  parseProgramId,
  pickLanguage,
  positionAfter,
  programId,
  type CampOpeningView,
  type CampAdoption,
  type CampProgramView,
  type CampRecord,
  type CardMove,
  type RepertoireColor,
  type RepertoireMove,
  type SrsCard,
} from '@sparring/shared';
import { structureOf } from '@sparring/tactics';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { editorOf } from '../auth/editor.js';
import { cardMoves } from '../repertoire/drillMoves.js';
import { buildLines, openingRecord, type BuildSources } from './buildLines.js';
import {
  answerDecision,
  decideSlots,
  decisionView,
  openSlots,
  questionAt,
  type Question,
} from './decide.js';
import {
  countSolved,
  gameKey,
  judgeGame,
  openWins,
  openingGame,
  winGame,
  winKey,
} from './games.js';

export interface CampProgramDeps {
  players: PlayerRepo;
  programs: CampProgramRepo;
  repertoire: Pick<RepertoireRepo, 'moves' | 'fixes' | 'change'>;
  positions: Pick<PositionIndex, 'openingGames'>;
  /** The player's rating on the Lichess scale; null before their first rated game. */
  rating: (playerId: string) => Promise<number | null>;
  sources: (rating: number) => BuildSources;
  /** The engine for a player who waits on the answer; the lines are built with the other one. */
  live: BuildSources['engine'];
  now?: () => Date;
}

const GAMES = 500;
/** The rating of a player whose level is not known yet. */
const DEFAULT_RATING = 1300;
const MAX_STRUCTURES = 2;
/** The thrown wins looked at: many more than any programme asks for. */
const MAX_WINS = 50;
const MAX_QUESTIONS = 500;
const DECIDE_AT = CAMP_STAGES.indexOf('decide');

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

export const campProgramRoutes: FastifyPluginAsync<CampProgramDeps> = async (app, deps) => {
  const { programs, repertoire } = deps;
  const now = deps.now ?? (() => new Date());
  // Only this process builds: a row without lines and without an entry was cut off by a restart.
  const builds = new Map<string, { state: 'building' | 'failed' }>();
  const buildKey = (playerId: string, id: string) => `${playerId}|${id}`;
  // Null for a place that asks nothing. Built again after a restart: a slot always means the same.
  const questions = new Map<string, Promise<Question | null>>();

  function question(playerId: string, row: CampProgramRow, slot: string) {
    const key = `${buildKey(playerId, row.program)}|${slot}`;
    const known = questions.get(key);
    if (known) return known;
    const { players, human } = deps.sources(row.rating);
    const found = questionAt(cardLines(row), slot, { engine: deps.live, players, human });
    questions.set(key, found);
    found.catch(() => questions.delete(key));
    if (questions.size > MAX_QUESTIONS) questions.delete(questions.keys().next().value!);
    return found;
  }

  const gamesOf = (playerId: string, color: RepertoireColor) =>
    deps.positions.openingGames(playerId, color, { limit: GAMES, maxPlies: FROM_GAMES.maxPlies });

  /** A question takes the engine a few seconds: it is made ready before the player asks for it. */
  function prepare(playerId: string, row: CampProgramRow, slots = slotsOf(row)) {
    const run = async () => {
      for (const slot of slots) if (await question(playerId, row, slot)) return;
    };
    run().catch(() => undefined);
  }

  function build(playerId: string, { program: id, rating, startedAt }: CampProgramRow) {
    const key = buildKey(playerId, id);
    const plan = parseProgramId(id);
    if (!plan || builds.get(key)?.state === 'building') return;
    const mine = { state: 'building' as 'building' | 'failed' };
    builds.set(key, mine);
    const run = async () => {
      const known = await cardMoves(repertoire, playerId, plan.color);
      const lines = await buildLines(
        {
          color: plan.color,
          trunk: openingRoot(openingById(plan.opening)!),
          ownMoves: campScale(rating).ownMoves,
          repertoire: known,
          games: await gamesOf(playerId, plan.color),
        },
        deps.sources(rating),
      );
      // A move already trained in the repertoire is not to be learned again.
      const cards = new Map(known.map((move) => [keyOf(move), move.card]));
      const withCards = lines.map((move) => ({ ...move, card: cards.get(keyOf(move)) ?? null }));
      await programs.saveLines(playerId, id, withCards, { startedAt, at: now() });
      // The programme may have been stopped and started again since: that build is another one.
      if (builds.get(key) === mine) builds.delete(key);
    };
    run().catch((err: unknown) => {
      app.log.warn({ err, program: id }, 'the lines of a camp programme could not be built');
      mine.state = 'failed';
    });
  }

  function view(
    playerId: string,
    row: CampProgramRow,
    mine: readonly CardMove[],
    wins: readonly ThrownWinRow[],
  ): CampProgramView | null {
    const plan = parseProgramId(row.program);
    if (!plan) return null;
    const lines = cardLines(row);
    const { missing, trained, conflict } = campAdoption(lines, mine);
    const stages = campProgress({ rating: row.rating, lines }, recordOf(row, wins), now());
    if (stages.some(({ stage, state }) => stage === 'decide' && state === 'open')) {
      prepare(playerId, row);
    }
    const locked = stages.findIndex(({ state }) => state !== 'done');
    const reached = locked < 0 ? stages.length : locked;
    // Without its lines a programme has nothing to learn yet, which is not the same as done.
    if (row.lines && reached > row.reached) {
      programs.reach(playerId, row.program, reached, now()).catch((err: unknown) => {
        app.log.warn({ err, program: row.program }, 'the stage reached could not be saved');
      });
    }
    return {
      id: row.program,
      ...plan,
      rating: row.rating,
      state: row.lines
        ? 'ready'
        : (builds.get(buildKey(playerId, row.program))?.state ?? 'building'),
      stages,
      drill: drillCounts(lines, now()),
      adoption: { missing, trained, conflict } satisfies CampAdoption,
      idea: ideaOf(lines, plan.color),
      structures: structuresOf(lines, plan.color),
    };
  }

  async function target(request: FastifyRequest, reply: FastifyReply) {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) {
      await reply.code(401).send({ error: 'this device has no player' });
      return null;
    }
    const { id } = request.params as { id: string };
    const plan = parseProgramId(id);
    const row = plan && (await programs.get(playerId, id));
    if (!row) {
      await reply.code(404).send({ error: 'unknown programme' });
      return null;
    }
    return { playerId, row, ...plan };
  }

  app.get('/camp/openings', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const views = await Promise.all(
      REPERTOIRE_COLORS.map(async (color) => {
        const games = await gamesOf(playerId, color);
        return OPENINGS.map((opening): CampOpeningView => ({
          opening: opening.id,
          color,
          ...openingRecord(games, openingRoot(opening)),
        }));
      }),
    );
    return views.flat().sort((a, b) => b.games - a.games);
  });

  app.get('/camp/programs', async (request, reply) => {
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const rows = await programs.list(playerId);
    for (const row of rows) {
      if (!row.lines && !builds.has(buildKey(playerId, row.program))) build(playerId, row);
    }
    const [wins, white, black] = await Promise.all([
      rows.length > 0 ? programs.thrownWins(playerId, MAX_WINS) : [],
      ...REPERTOIRE_COLORS.map((color) => cardMoves(repertoire, playerId, color)),
    ]);
    return rows.flatMap((row) => {
      const mine = parseProgramId(row.program)?.color === 'white' ? white! : black!;
      return view(playerId, row, mine, wins) ?? [];
    });
  });

  /** Also builds again a programme whose lines failed. */
  app.post('/camp/programs', async (request, reply) => {
    const body = campProgramRequestSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid programme' });
    const playerId = await editorOf(deps.players, request);
    if (!playerId) return reply.code(401).send({ error: 'this device has no player' });
    const id = programId(body.data.opening, body.data.color);
    await programs.start(playerId, id, (await deps.rating(playerId)) ?? DEFAULT_RATING, now());
    const row = (await programs.get(playerId, id))!;
    if (!row.lines) build(playerId, row);
    return reply.code(202).send({ id });
  });

  /** Takes the programme's lines, with their cards, into the repertoire. */
  app.post('/camp/programs/:id/repertoire', async (request, reply) => {
    const body = campAdoptSchema.safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: 'invalid request' });
    const who = await target(request, reply);
    if (!who) return;
    if (!who.row.lines) return reply.code(409).send({ error: 'the lines are not ready' });
    const { playerId, color } = who;
    const current = await cardMoves(repertoire, playerId, color);
    const { change, conflict } = campAdoption(cardLines(who.row), current);
    if (conflict && !body.data.replace) {
      return reply.code(409).send({ error: 'the repertoire plays another move', conflict });
    }
    await repertoire.change(playerId, color, change);
    return reply.code(204).send();
  });

  app.post('/camp/programs/:id/understood', async (request, reply) => {
    const who = await target(request, reply);
    if (!who) return;
    await programs.understood(who.playerId, who.row.program, now());
    return reply.code(204).send();
  });

  app.get('/camp/programs/:id/decision', async (request, reply) => {
    const who = await target(request, reply);
    if (!who) return;
    const { playerId, row, color } = who;
    if (!row.lines) return reply.code(409).send({ error: 'the lines are not ready' });
    const language = pickLanguage([String((request.query as { language?: string }).language)]);
    const slots = slotsOf(row);
    for (const [i, slot] of slots.entries()) {
      const found = await question(playerId, row, slot);
      if (!found) continue;
      prepare(playerId, row, slots.slice(i + 1));
      return { question: decisionView(found, color, language) };
    }
    // Every position left has only good moves: the stage has nothing more to ask.
    if (row.reached >= DECIDE_AT) await programs.reach(playerId, row.program, DECIDE_AT + 1, now());
    return { question: null };
  });

  app.post('/camp/programs/:id/decision', async (request, reply) => {
    const body = campDecideSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid answer' });
    const who = await target(request, reply);
    if (!who) return;
    const { slot, uci, hinted, timeMs, language } = body.data;
    const { playerId, row } = who;
    const found = await question(playerId, row, slot);
    const answer = found && (await answerDecision(found, uci, row.rating, language, deps.live));
    if (!answer) return reply.code(404).send({ error: 'unknown question' });
    await programs.attempt(playerId, row.program, {
      stage: 'decide',
      key: slot,
      success: answer.correct,
      timeMs,
      hints: hinted ? 1 : 0,
      at: now(),
    });
    return answer;
  });

  /** The next game of a stage, or null when the player has no won position left to win. */
  app.get('/camp/programs/:id/game', async (request, reply) => {
    const query = campGameStageSchema.safeParse(request.query);
    if (!query.success) return reply.code(400).send({ error: 'invalid stage' });
    const who = await target(request, reply);
    if (!who) return;
    const { playerId, row } = who;
    if (query.data.stage === 'play') return { game: openingGame(row, who) };
    const [win] = openWins(row, await programs.thrownWins(playerId, MAX_WINS));
    return { game: win ? winGame(row, win) : null };
  });

  app.post('/camp/programs/:id/game', { bodyLimit: 8192 }, async (request, reply) => {
    const body = campGameResultSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'invalid game' });
    const who = await target(request, reply);
    if (!who) return;
    const { playerId, row, color } = who;
    const { stage, key, moves, timeMs } = body.data;
    const win =
      stage === 'finish'
        ? (await programs.thrownWins(playerId, MAX_WINS)).find((w) => winKey(w) === key)
        : null;
    if (win === undefined) return reply.code(404).send({ error: 'unknown position' });
    const start = win?.moves ?? openingGame(row, who).moves;
    const judged = judgeGame(body.data, start, win?.color ?? color);
    if (!judged) return reply.code(400).send({ error: 'not a finished game of this stage' });
    await programs.attempt(playerId, row.program, {
      stage,
      key: win ? winKey(win) : gameKey(moves),
      success: judged.success,
      timeMs,
      hints: 0,
      at: now(),
    });
    return judged;
  });

  app.delete('/camp/programs/:id', async (request, reply) => {
    const who = await target(request, reply);
    if (!who) return;
    await programs.remove(who.playerId, who.row.program);
    builds.delete(buildKey(who.playerId, who.row.program));
    return reply.code(204).send();
  });
};

const cardLines = (row: CampProgramRow): CardMove[] =>
  (row.lines ?? []).map((move) => ({ ...move, card: move.card as SrsCard | null }));

const slotsOf = (row: CampProgramRow) => openSlots(decideSlots(cardLines(row)), row.attempts);

const recordOf = (row: CampProgramRow, wins: readonly ThrownWinRow[]): CampRecord => ({
  understood: row.understood,
  reached: row.reached,
  decided: countSolved(row, 'decide'),
  played: countSolved(row, 'play'),
  finished: countSolved(row, 'finish'),
  winnable: openWins(row, wins).length,
});

function ideaOf(lines: readonly RepertoireMove[], color: RepertoireColor): string | null {
  for (const move of lines) {
    const idea = ideaAt(positionAfter(move.position, move.uci));
    if (idea?.color === color) return idea.id;
  }
  return null;
}

/** The pawn structures most of the lines lead to. */
function structuresOf(
  lines: readonly RepertoireMove[],
  color: RepertoireColor,
): CampProgramView['structures'] {
  const side = color === 'white' ? 'w' : 'b';
  const seen = new Map<string, { count: number; view: CampProgramView['structures'][number] }>();
  for (const move of lines) {
    const found = structureOf(`${positionAfter(move.position, move.uci)} 0 1`);
    if (!found) continue;
    const mine = found.owner === side;
    const key = `${found.id}|${mine}`;
    const entry = seen.get(key) ?? { count: 0, view: { id: found.id, mine } };
    entry.count += 1;
    seen.set(key, entry);
  }
  return [...seen.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_STRUCTURES)
    .map((entry) => entry.view);
}
