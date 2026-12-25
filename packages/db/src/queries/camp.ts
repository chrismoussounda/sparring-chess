import { and, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { campCards, camps } from '../schema/camp.js';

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
  /** The camps in progress, one per plan, the last played first. */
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
