import { and, asc, eq, isNull, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import {
  openingFixes,
  puzzleAttempts,
  repertoireMoves,
  repertoireRemoved,
} from '../schema/games.js';

type Color = 'white' | 'black';

export interface RepertoireMoveRow {
  position: string;
  uci: string;
  san: string;
  own: boolean;
}

export interface RepertoireCardRow extends RepertoireMoveRow {
  card: unknown;
}

export interface RepertoireReview {
  position: string;
  uci: string;
  card: unknown;
  success: boolean;
  hints: number;
  timeMs: number;
}

export interface RepertoireChange {
  remove: { position: string; uci: string }[];
  /** A move already trained elsewhere brings its card. */
  add: (RepertoireMoveRow & { card?: unknown })[];
  /** Removed moves the player deleted, remembered so the rebuild after an import leaves them out. */
  deleted?: { position: string; uci: string }[];
  /** A rebuild filling gaps: moves the player deleted are left out and stay remembered. */
  fill?: boolean;
}

export interface OpeningFixRow {
  position: string;
  line: string[];
  habit: { uci: string; san: string };
  fix: { uci: string; san: string };
  card: unknown;
  createdAt: Date;
}

export interface RepertoireRepo {
  moves(playerId: string, color: Color): Promise<RepertoireCardRow[]>;
  /**
   * Removes, then adds, in one transaction; returns how many moves were new. Unless it fills, an
   * added move is no longer one the player deleted.
   */
  change(playerId: string, color: Color, change: RepertoireChange): Promise<number>;
  removedMoves(playerId: string, color: Color): Promise<{ position: string; uci: string }[]>;
  /** Saves an own move's card with the attempt; false when the move is not an own move. */
  review(playerId: string, color: Color, review: RepertoireReview): Promise<boolean>;
  fixes(playerId: string, color: Color): Promise<OpeningFixRow[]>;
  /**
   * A position that already has a fix for the same habit keeps it, with its date and card, and a
   * dropped one stays dropped; a new habit there replaces it and starts again. Returns the
   * positions whose fix was added or replaced.
   */
  addFixes(
    playerId: string,
    color: Color,
    fixes: Omit<OpeningFixRow, 'card' | 'createdAt'>[],
  ): Promise<string[]>;
  /** Saves a fix's card with the attempt; false when the position has no fix. */
  reviewFix(playerId: string, color: Color, review: RepertoireReview): Promise<boolean>;
  /** Drops the fix until the position shows another habit; false when the position has no fix. */
  removeFix(playerId: string, color: Color, position: string): Promise<boolean>;
}

export function repertoireRepo(db: Db): RepertoireRepo {
  return {
    moves: (playerId, color) =>
      db
        .select({
          position: repertoireMoves.position,
          uci: repertoireMoves.uci,
          san: repertoireMoves.san,
          own: repertoireMoves.own,
          card: repertoireMoves.card,
        })
        .from(repertoireMoves)
        .where(and(eq(repertoireMoves.playerId, playerId), eq(repertoireMoves.color, color)))
        .orderBy(asc(repertoireMoves.createdAt), asc(repertoireMoves.uci)),

    change: (playerId, color, { remove, add, deleted = [], fill = false }) =>
      db.transaction(async (tx) => {
        // Read committed lets a fill read the marks before a delete commits and then insert the
        // deleted move again; one change per repertoire at a time closes that gap.
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtext(${`repertoire:${playerId}:${color}`}))`,
        );
        const mine = and(eq(repertoireMoves.playerId, playerId), eq(repertoireMoves.color, color));
        const marks = and(
          eq(repertoireRemoved.playerId, playerId),
          eq(repertoireRemoved.color, color),
        );
        const keyIn = (keys: { position: string; uci: string }[]) =>
          or(
            ...keys.map((key) =>
              and(eq(repertoireRemoved.position, key.position), eq(repertoireRemoved.uci, key.uci)),
            ),
          );
        for (let i = 0; i < remove.length; i += 500) {
          const keys = remove
            .slice(i, i + 500)
            .map((key) =>
              and(eq(repertoireMoves.position, key.position), eq(repertoireMoves.uci, key.uci)),
            );
          await tx.delete(repertoireMoves).where(and(mine, or(...keys)));
        }
        if (deleted.length > 0) {
          await tx
            .insert(repertoireRemoved)
            .values(deleted.map(({ position, uci }) => ({ playerId, color, position, uci })))
            .onConflictDoNothing();
        }
        let added = 0;
        for (let i = 0; i < add.length; i += 500) {
          let batch = add.slice(i, i + 500);
          if (fill) {
            const marked = new Set(
              (
                await tx
                  .select({ position: repertoireRemoved.position, uci: repertoireRemoved.uci })
                  .from(repertoireRemoved)
                  .where(and(marks, keyIn(batch)))
              ).map((key) => `${key.position}|${key.uci}`),
            );
            batch = batch.filter((move) => !marked.has(`${move.position}|${move.uci}`));
          } else {
            await tx.delete(repertoireRemoved).where(and(marks, keyIn(batch)));
          }
          if (batch.length === 0) continue;
          const inserted = await tx
            .insert(repertoireMoves)
            .values(batch.map((move) => ({ ...move, playerId, color })))
            .onConflictDoNothing()
            .returning({ uci: repertoireMoves.uci });
          added += inserted.length;
        }
        return added;
      }),

    removedMoves: (playerId, color) =>
      db
        .select({ position: repertoireRemoved.position, uci: repertoireRemoved.uci })
        .from(repertoireRemoved)
        .where(and(eq(repertoireRemoved.playerId, playerId), eq(repertoireRemoved.color, color))),

    review: (playerId, color, review) =>
      db.transaction(async (tx) => {
        const updated = await tx
          .update(repertoireMoves)
          .set({ card: review.card })
          .where(
            and(
              eq(repertoireMoves.playerId, playerId),
              eq(repertoireMoves.color, color),
              eq(repertoireMoves.position, review.position),
              eq(repertoireMoves.uci, review.uci),
              eq(repertoireMoves.own, true),
            ),
          )
          .returning({ uci: repertoireMoves.uci });
        if (updated.length === 0) return false;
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

    async fixes(playerId, color) {
      const rows = await db
        .select()
        .from(openingFixes)
        .where(
          and(
            eq(openingFixes.playerId, playerId),
            eq(openingFixes.color, color),
            isNull(openingFixes.dismissedAt),
          ),
        )
        .orderBy(asc(openingFixes.createdAt), asc(openingFixes.position));
      return rows.map((row) => ({
        position: row.position,
        line: row.line,
        habit: { uci: row.habitUci, san: row.habitSan },
        fix: { uci: row.fixUci, san: row.fixSan },
        card: row.card,
        createdAt: row.createdAt,
      }));
    },

    async addFixes(playerId, color, fixes) {
      if (fixes.length === 0) return [];
      const inserted = await db
        .insert(openingFixes)
        .values(
          fixes.map((f) => ({
            playerId,
            color,
            position: f.position,
            line: f.line,
            habitUci: f.habit.uci,
            habitSan: f.habit.san,
            fixUci: f.fix.uci,
            fixSan: f.fix.san,
          })),
        )
        .onConflictDoUpdate({
          target: [openingFixes.playerId, openingFixes.color, openingFixes.position],
          set: {
            line: sql`excluded.line`,
            habitUci: sql`excluded.habit_uci`,
            habitSan: sql`excluded.habit_san`,
            fixUci: sql`excluded.fix_uci`,
            fixSan: sql`excluded.fix_san`,
            card: null,
            createdAt: sql`now()`,
            dismissedAt: null,
          },
          setWhere: sql`${openingFixes.habitUci} <> excluded.habit_uci`,
        })
        .returning({ position: openingFixes.position });
      return inserted.map((row) => row.position);
    },

    reviewFix: (playerId, color, review) =>
      db.transaction(async (tx) => {
        const updated = await tx
          .update(openingFixes)
          .set({ card: review.card })
          .where(
            and(
              eq(openingFixes.playerId, playerId),
              eq(openingFixes.color, color),
              eq(openingFixes.position, review.position),
              isNull(openingFixes.dismissedAt),
            ),
          )
          .returning({ position: openingFixes.position });
        if (updated.length === 0) return false;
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

    async removeFix(playerId, color, position) {
      const removed = await db
        .update(openingFixes)
        .set({ dismissedAt: sql`now()` })
        .where(
          and(
            eq(openingFixes.playerId, playerId),
            eq(openingFixes.color, color),
            eq(openingFixes.position, position),
            isNull(openingFixes.dismissedAt),
          ),
        )
        .returning({ position: openingFixes.position });
      return removed.length > 0;
    },
  };
}
