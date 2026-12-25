import { and, eq, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { campCards } from '../schema/camp.js';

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
