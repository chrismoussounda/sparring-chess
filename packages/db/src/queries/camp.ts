import { and, asc, desc, eq, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { campCards, campMoves, campPrograms, camps } from '../schema/camp.js';
import { puzzleAttempts } from '../schema/games.js';
import type { RepertoireReview } from './repertoire.js';

export interface CampCardInput {
  color: 'white' | 'black';
  moves: string[];
  fen: string;
  opening: string | null;
  elo: number;
}

export interface CampCardRow extends CampCardInput {
  id: string;
  card: unknown;
  nextDueAt: Date | null;
  timesSeen: number;
}

export interface CampRepo {
  /**
   * Saves the position once per player, colour and position and returns the card's id. A card
   * already there is left alone unless the position was `missed`, which brings its due date forward.
   */
  save(playerId: string, input: CampCardInput, dueAt: Date, missed: boolean): Promise<string>;
  get(playerId: string, id: string): Promise<CampCardRow | null>;
  /** Stores the card after a review; `fixed` counts the answers that made sense. */
  /** Grades the card only if it is due at `at`; false when it was not (already graded). */
  graded(
    playerId: string,
    id: string,
    card: unknown,
    dueAt: Date,
    fixed: boolean,
    at: Date,
  ): Promise<boolean>;
}

export function campRepo(db: Db): CampRepo {
  return {
    async save(playerId, input, dueAt, missed) {
      return db.transaction(async (tx) => {
        const [same] = await tx
          .select({ id: campCards.id })
          .from(campCards)
          .where(
            and(
              eq(campCards.playerId, playerId),
              eq(campCards.color, input.color),
              eq(campCards.fen, input.fen),
            ),
          )
          .orderBy(campCards.createdAt)
          .limit(1)
          .for('update');
        if (same && !missed) return same.id;
        if (same) {
          // Missed again: the card comes back no later than a new one would.
          await tx
            .update(campCards)
            .set({
              moves: input.moves,
              opening: input.opening,
              elo: input.elo,
              nextDueAt: sql`least(${campCards.nextDueAt}, ${dueAt.toISOString()}::timestamptz)`,
            })
            .where(eq(campCards.id, same.id));
          return same.id;
        }
        const [row] = await tx
          .insert(campCards)
          .values({ playerId, ...input, nextDueAt: dueAt })
          .returning({ id: campCards.id });
        return row!.id;
      });
    },
    async get(playerId, id) {
      const [row] = await db
        .select()
        .from(campCards)
        .where(and(eq(campCards.playerId, playerId), eq(campCards.id, id)));
      if (!row) return null;
      return {
        id: row.id,
        color: row.color,
        moves: row.moves,
        fen: row.fen,
        opening: row.opening,
        elo: row.elo,
        card: row.card,
        nextDueAt: row.nextDueAt,
        timesSeen: row.timesSeen,
      };
    },
    async graded(playerId, id, card, dueAt, fixed, at) {
      const rows = await db
        .update(campCards)
        .set({
          card,
          nextDueAt: dueAt,
          timesSeen: sql`${campCards.timesSeen} + 1`,
          timesFixed: fixed ? sql`${campCards.timesFixed} + 1` : campCards.timesFixed,
          status: fixed ? 'improving' : 'repeated',
        })
        .where(
          and(
            eq(campCards.playerId, playerId),
            eq(campCards.id, id),
            or(isNull(campCards.nextDueAt), lte(campCards.nextDueAt, at)),
          ),
        )
        .returning({ id: campCards.id });
      return rows.length > 0;
    },
  };
}

export interface SavedCampInput {
  plan: string;
  color: 'white' | 'black';
  opening: string | null;
  elo: number;
  personality: 'human' | 'limited';
  moves: string[];
  judged: { verdict: string; principles: string[] }[];
}

export interface SavedCampRow extends SavedCampInput {
  id: string;
  updatedAt: Date;
}

export interface SavedCampRepo {
  /** The player's camps, one per plan, the last played first. */
  list(playerId: string): Promise<SavedCampRow[]>;
  /** Keeps the camp of the plan at this line; returns its id. */
  save(playerId: string, input: SavedCampInput, at: Date): Promise<string>;
  /** Drops the camp and any other copy of its plan; false when the player has no such camp. */
  remove(playerId: string, id: string): Promise<boolean>;
}

export function savedCampRepo(db: Db): SavedCampRepo {
  return {
    async list(playerId) {
      const rows = await db
        .selectDistinctOn([camps.plan])
        .from(camps)
        .where(eq(camps.playerId, playerId))
        .orderBy(camps.plan, desc(camps.updatedAt));
      return rows
        .map((row) => ({
          id: row.id,
          plan: row.plan,
          color: row.color,
          opening: row.opening,
          elo: row.elo,
          personality: row.personality,
          moves: row.moves,
          judged: row.judged,
          updatedAt: row.updatedAt,
        }))
        .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
    },
    async save(playerId, input, at) {
      return db.transaction(async (tx) => {
        const [same] = await tx
          .select({ id: camps.id })
          .from(camps)
          .where(and(eq(camps.playerId, playerId), eq(camps.plan, input.plan)))
          .orderBy(desc(camps.updatedAt))
          .limit(1)
          .for('update');
        if (same) {
          await tx
            .update(camps)
            .set({ moves: input.moves, judged: input.judged, updatedAt: at })
            .where(eq(camps.id, same.id));
          return same.id;
        }
        const [row] = await tx
          .insert(camps)
          .values({ playerId, ...input, createdAt: at, updatedAt: at })
          .returning({ id: camps.id });
        return row!.id;
      });
    },
    async remove(playerId, id) {
      const rows = await db
        .delete(camps)
        .where(
          and(
            eq(camps.playerId, playerId),
            sql`${camps.plan} = (select plan from camps where id = ${id} and player_id = ${playerId})`,
          ),
        )
        .returning({ id: camps.id });
      return rows.length > 0;
    },
  };
}

const START_POSITION = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq';
/** Win percentage from which a position should be won. */
const WINNING = 80;
/** Later than this, a game leaves too few moves before the camp's own limit. */
const MAX_THROWN_PLY = 200;

export interface CampMoveRow {
  position: string;
  uci: string;
  san: string;
  own: boolean;
  card: unknown;
}

export interface CampProgramRow {
  program: string;
  rating: number;
  /** From the most met to the rarest; null until they are chosen. */
  lines: CampMoveRow[] | null;
  understood: boolean;
  /** How many stages the player finished, even if one would be open again today. */
  reached: number;
  startedAt: Date;
  /** What the player tried in it since they started it, oldest first. */
  attempts: CampAttemptRow[];
}

export interface CampAttemptRow {
  stage: 'decide' | 'play' | 'finish';
  /** Tells one exercise of the stage from another. */
  key: string;
  success: boolean;
}

/** A game the player did not win, at the last of their moves from a winning position. */
export interface ThrownWinRow {
  gameId: string;
  ply: number;
  color: 'white' | 'black';
  /** UCI moves from the start to the position. */
  moves: string[];
  white: string;
  black: string;
  playedAt: Date;
}

export interface CampProgramRepo {
  /** The programmes the player follows, the last one used first. */
  list(playerId: string): Promise<CampProgramRow[]>;
  get(playerId: string, program: string): Promise<CampProgramRow | null>;
  /** Starts the programme, without its lines yet; one already started keeps its progress. */
  start(playerId: string, program: string, rating: number, at: Date): Promise<void>;
  /** False when that start of the programme is gone or already has its lines, which stay. */
  saveLines(
    playerId: string,
    program: string,
    lines: CampMoveRow[],
    when: { startedAt: Date; at: Date },
  ): Promise<boolean>;
  /** Remembers how many stages the player has finished; never lowers it. */
  reach(playerId: string, program: string, stages: number, at: Date): Promise<void>;
  /** Saves an own move's card with the attempt; false when the move is not an own move. */
  review(playerId: string, program: string, review: RepertoireReview): Promise<boolean>;
  /** False when the player does not follow the programme. */
  understood(playerId: string, program: string, at: Date): Promise<boolean>;
  attempt(
    playerId: string,
    program: string,
    attempt: CampAttemptRow & { timeMs: number; hints: number; at: Date },
  ): Promise<void>;
  /** The latest first. */
  thrownWins(playerId: string, limit: number): Promise<ThrownWinRow[]>;
  remove(playerId: string, program: string): Promise<boolean>;
}

export function campProgramRepo(db: Db): CampProgramRepo {
  const one = (playerId: string, program: string) =>
    and(eq(campPrograms.playerId, playerId), eq(campPrograms.program, program));
  const movesOf = (playerId: string, program: string) =>
    and(eq(campMoves.playerId, playerId), eq(campMoves.program, program));

  async function read(playerId: string, program?: string): Promise<CampProgramRow[]> {
    const rows = await db
      .select({
        program: campPrograms.program,
        rating: campPrograms.rating,
        lines: campPrograms.lines,
        understood: campPrograms.understood,
        reached: campPrograms.reached,
        startedAt: campPrograms.createdAt,
      })
      .from(campPrograms)
      .where(program ? one(playerId, program) : eq(campPrograms.playerId, playerId))
      .orderBy(desc(campPrograms.updatedAt));
    if (rows.length === 0) return [];
    const cards = await db
      .select({
        program: campMoves.program,
        position: campMoves.position,
        uci: campMoves.uci,
        card: campMoves.card,
      })
      .from(campMoves)
      .where(program ? movesOf(playerId, program) : eq(campMoves.playerId, playerId));
    const cardOf = new Map(
      cards.map(({ program: of, position, uci, card }) => [`${of}|${position}|${uci}`, card]),
    );
    const tried = await db
      .select({
        id: puzzleAttempts.puzzleId,
        success: puzzleAttempts.success,
        at: puzzleAttempts.at,
      })
      .from(puzzleAttempts)
      .where(and(eq(puzzleAttempts.playerId, playerId), eq(puzzleAttempts.source, 'camp')))
      .orderBy(asc(puzzleAttempts.at));
    return rows.map((row) => ({
      ...row,
      attempts: tried.flatMap(({ id, success, at }) => {
        const [of, stage, ...key] = id.split('|');
        if (of !== row.program || at < row.startedAt) return [];
        return [{ stage: stage as CampAttemptRow['stage'], key: key.join('|'), success }];
      }),
      lines:
        row.lines?.map((move) => ({
          ...move,
          card: cardOf.get(`${row.program}|${move.position}|${move.uci}`) ?? null,
        })) ?? null,
    }));
  }

  return {
    list: (playerId) => read(playerId),
    get: async (playerId, program) => (await read(playerId, program))[0] ?? null,
    async start(playerId, program, rating, at) {
      await db
        .insert(campPrograms)
        .values({ playerId, program, rating, createdAt: at, updatedAt: at })
        .onConflictDoNothing();
    },
    saveLines: (playerId, program, lines, { startedAt, at }) =>
      db.transaction(async (tx) => {
        const rows = await tx
          .update(campPrograms)
          .set({ lines: lines.map(({ card: _, ...move }) => move), updatedAt: at })
          .where(
            and(
              one(playerId, program),
              isNull(campPrograms.lines),
              eq(campPrograms.createdAt, startedAt),
            ),
          )
          .returning({ program: campPrograms.program });
        if (rows.length === 0) return false;
        const known = lines.filter((move) => move.own && move.card);
        if (known.length > 0) {
          await tx
            .insert(campMoves)
            .values(
              known.map(({ position, uci, card }) => ({
                playerId,
                program,
                position,
                uci,
                card,
                createdAt: at,
              })),
            )
            .onConflictDoNothing();
        }
        return true;
      }),
    async reach(playerId, program, stages, at) {
      await db
        .update(campPrograms)
        .set({ reached: stages, updatedAt: at })
        .where(and(one(playerId, program), lt(campPrograms.reached, stages)));
    },
    review: (playerId, program, review) =>
      db.transaction(async (tx) => {
        const { position, uci, card } = review;
        const [row] = await tx
          .select({ lines: campPrograms.lines })
          .from(campPrograms)
          .where(one(playerId, program));
        if (!row?.lines?.some((m) => m.own && m.position === position && m.uci === uci)) {
          return false;
        }
        await tx
          .insert(campMoves)
          .values({ playerId, program, position, uci, card })
          .onConflictDoUpdate({
            target: [campMoves.playerId, campMoves.program, campMoves.position, campMoves.uci],
            set: { card },
          });
        const color = review.position.split(' ')[1] === 'w' ? 'white' : 'black';
        await tx.insert(puzzleAttempts).values({
          playerId,
          source: 'opening',
          puzzleId: `${color}|${review.position}|${review.uci}`,
          success: review.success,
          timeMs: review.timeMs,
          hints: review.hints,
        });
        return true;
      }),
    async understood(playerId, program, at) {
      const rows = await db
        .update(campPrograms)
        .set({ understood: true, updatedAt: at })
        .where(one(playerId, program))
        .returning({ program: campPrograms.program });
      return rows.length > 0;
    },
    async attempt(playerId, program, { stage, key, ...attempt }) {
      await db
        .insert(puzzleAttempts)
        .values({ playerId, source: 'camp', puzzleId: `${program}|${stage}|${key}`, ...attempt });
    },
    async thrownWins(playerId, limit) {
      const rows = await db.execute<{
        game_id: string;
        ply: number;
        my_color: 'white' | 'black';
        moves: string[];
        white: string;
        black: string;
        played_at: string | Date;
      }>(sql`
        select t.*, (
          select array_agg(b.move_uci order by b.ply) from analyses b
          where b.game_id = t.game_id and b.ply < t.ply
        ) as moves
        from (
          select distinct on (g.id) g.id as game_id, a.ply, g.my_color, g.white, g.black, g.played_at
          from games g
          join analyses a on a.game_id = g.id
          -- A game set up from another position cannot be replayed from the first move.
          join analyses f on f.game_id = g.id and f.ply = 1 and f.fen like ${`${START_POSITION} %`}
          where g.player_id = ${playerId}
            and g.result in ('1/2-1/2', case g.my_color when 'white' then '0-1' else '1-0' end)
            and a.win_before >= ${WINNING}
            and (a.ply % 2 = 1) = (g.my_color = 'white')
            and a.ply between 2 and ${MAX_THROWN_PLY}
          order by g.id, a.ply desc
        ) t
        order by t.played_at desc
        limit ${limit}`);
      return rows.map((row) => ({
        gameId: row.game_id,
        ply: row.ply,
        color: row.my_color,
        moves: row.moves,
        white: row.white,
        black: row.black,
        playedAt: new Date(row.played_at),
      }));
    },
    remove: (playerId, program) =>
      db.transaction(async (tx) => {
        await tx.delete(campMoves).where(movesOf(playerId, program));
        const rows = await tx
          .delete(campPrograms)
          .where(one(playerId, program))
          .returning({ program: campPrograms.program });
        return rows.length > 0;
      }),
  };
}
