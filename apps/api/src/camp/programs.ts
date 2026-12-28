import type {
  CampProgramRepo,
  CampProgramRow,
  PlayerRepo,
  PositionIndex,
  RepertoireRepo,
} from '@sparring/db';
import {
  FROM_GAMES,
  OPENINGS,
  REPERTOIRE_COLORS,
  campAdoptSchema,
  campAdoption,
  campProgramRequestSchema,
  campProgress,
  campScale,
  drillCounts,
  ideaAt,
  openingById,
  openingRoot,
  parseProgramId,
  positionAfter,
  programId,
  type CampOpeningView,
  type CampAdoption,
  type CampProgramView,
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

export interface CampProgramDeps {
  players: PlayerRepo;
  programs: CampProgramRepo;
  repertoire: Pick<RepertoireRepo, 'moves' | 'fixes' | 'change'>;
  positions: Pick<PositionIndex, 'openingGames'>;
  /** The player's rating on the Lichess scale; null before their first rated game. */
  rating: (playerId: string) => Promise<number | null>;
  sources: (rating: number) => BuildSources;
  now?: () => Date;
}

const GAMES = 500;
/** The rating of a player whose level is not known yet. */
const DEFAULT_RATING = 1300;
const MAX_STRUCTURES = 2;

const keyOf = (move: { position: string; uci: string }) => `${move.position}|${move.uci}`;

export const campProgramRoutes: FastifyPluginAsync<CampProgramDeps> = async (app, deps) => {
  const { programs, repertoire } = deps;
  const now = deps.now ?? (() => new Date());
  // Only this process builds: a row without lines and without an entry was cut off by a restart.
  const builds = new Map<string, 'building' | 'failed'>();
  const buildKey = (playerId: string, id: string) => `${playerId}|${id}`;

  const gamesOf = (playerId: string, color: RepertoireColor) =>
    deps.positions.openingGames(playerId, color, { limit: GAMES, maxPlies: FROM_GAMES.maxPlies });

  function build(playerId: string, { program: id, rating }: CampProgramRow) {
    const key = buildKey(playerId, id);
    const plan = parseProgramId(id);
    if (!plan || builds.get(key) === 'building') return;
    builds.set(key, 'building');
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
      await programs.saveLines(playerId, id, withCards, now());
      builds.delete(key);
    };
    run().catch((err: unknown) => {
      app.log.warn({ err, program: id }, 'the lines of a camp programme could not be built');
      builds.set(key, 'failed');
    });
  }

  function view(
    playerId: string,
    row: CampProgramRow,
    mine: readonly CardMove[],
  ): CampProgramView | null {
    const plan = parseProgramId(row.program);
    if (!plan) return null;
    const lines = cardLines(row);
    const { missing, conflict } = campAdoption(lines, mine);
    return {
      id: row.program,
      ...plan,
      rating: row.rating,
      state: row.lines ? 'ready' : (builds.get(buildKey(playerId, row.program)) ?? 'building'),
      stages: campProgress({ rating: row.rating, lines }, row, now()),
      drill: drillCounts(lines, now()),
      adoption: { missing, conflict } satisfies CampAdoption,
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
    return { playerId, row, color: plan.color };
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
    const [white, black] = await Promise.all(
      REPERTOIRE_COLORS.map((color) => cardMoves(repertoire, playerId, color)),
    );
    return rows.flatMap((row) => {
      const mine = parseProgramId(row.program)?.color === 'white' ? white! : black!;
      return view(playerId, row, mine) ?? [];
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
