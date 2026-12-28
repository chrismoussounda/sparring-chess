import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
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
  decided: number;
  played: number;
  finished: number;
}

export interface CampProgramRepo {
  /** The programmes the player follows, the last one used first. */
  list(playerId: string): Promise<CampProgramRow[]>;
  get(playerId: string, program: string): Promise<CampProgramRow | null>;
  /** Starts the programme, without its lines yet; one already started keeps its progress. */
  start(playerId: string, program: string, rating: number, at: Date): Promise<void>;
  /** False when the player no longer follows the programme. */
  saveLines(playerId: string, program: string, lines: CampMoveRow[], at: Date): Promise<boolean>;
  /** Saves an own move's card with the attempt; false when the move is not an own move. */
  review(playerId: string, program: string, review: RepertoireReview): Promise<boolean>;
  /** False when the player does not follow the programme. */
  understood(playerId: string, program: string, at: Date): Promise<boolean>;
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
        built: campPrograms.built,
        understood: campPrograms.understood,
        decided: campPrograms.decided,
        played: campPrograms.played,
        finished: campPrograms.finished,
      })
      .from(campPrograms)
      .where(program ? one(playerId, program) : eq(campPrograms.playerId, playerId))
      .orderBy(desc(campPrograms.updatedAt));
    if (rows.length === 0) return [];
    const moves = await db
      .select({
        program: campMoves.program,
        position: campMoves.position,
        uci: campMoves.uci,
        san: campMoves.san,
        own: campMoves.own,
        card: campMoves.card,
      })
      .from(campMoves)
      .where(program ? movesOf(playerId, program) : eq(campMoves.playerId, playerId))
      .orderBy(asc(campMoves.rank), asc(campMoves.uci));
    return rows.map(({ built, ...row }) => ({
      ...row,
      lines: built
        ? moves.filter((m) => m.program === row.program).map(({ program: _, ...move }) => move)
        : null,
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
    saveLines: (playerId, program, lines, at) =>
      db.transaction(async (tx) => {
        const rows = await tx
          .update(campPrograms)
          .set({ built: true, updatedAt: at })
          .where(one(playerId, program))
          .returning({ program: campPrograms.program });
        if (rows.length === 0) return false;
        await tx.delete(campMoves).where(movesOf(playerId, program));
        await tx
          .insert(campMoves)
          .values(lines.map((move, rank) => ({ ...move, playerId, program, rank, createdAt: at })));
        return true;
      }),
    review: (playerId, program, review) =>
      db.transaction(async (tx) => {
        const updated = await tx
          .update(campMoves)
          .set({ card: review.card })
          .where(
            and(
              movesOf(playerId, program),
              eq(campMoves.position, review.position),
              eq(campMoves.uci, review.uci),
              eq(campMoves.own, true),
            ),
          )
          .returning({ uci: campMoves.uci });
        if (updated.length === 0) return false;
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
