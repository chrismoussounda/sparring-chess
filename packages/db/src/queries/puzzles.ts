import {
  and,
  arrayContains,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  lt,
  lte,
  notExists,
  sql,
} from 'drizzle-orm';
import type { Db } from '../client.js';
import { puzzleAttempts } from '../schema/games.js';
import { lichessPuzzleReviews, lichessPuzzles, puzzleRatings } from '../schema/puzzles.js';

export type LichessPuzzleRow = typeof lichessPuzzles.$inferInsert;

export interface LichessPuzzleStore {
  save(rows: LichessPuzzleRow[]): Promise<void>;
  /**
   * Deletes the puzzles an import started at `importedAt` did not see, except those a player has
   * tried: deleting them would cascade to their reviews and lose due puzzles. Returns how many.
   */
  removeOlderThan(importedAt: Date): Promise<number>;
  count(): Promise<number>;
}

export function lichessPuzzleStore(db: Db): LichessPuzzleStore {
  return {
    save: async (rows) => {
      if (rows.length === 0) return;
      await db
        .insert(lichessPuzzles)
        .values(rows)
        .onConflictDoUpdate({
          target: lichessPuzzles.id,
          set: {
            fen: sql`excluded.fen`,
            moves: sql`excluded.moves`,
            rating: sql`excluded.rating`,
            ratingDeviation: sql`excluded.rating_deviation`,
            popularity: sql`excluded.popularity`,
            plays: sql`excluded.plays`,
            themes: sql`excluded.themes`,
            openingTags: sql`excluded.opening_tags`,
            importedAt: sql`excluded.imported_at`,
          },
        });
    },
    removeOlderThan: async (importedAt) => {
      const removed = await db
        .delete(lichessPuzzles)
        .where(
          and(
            lt(lichessPuzzles.importedAt, importedAt),
            notExists(
              db
                .select({ id: lichessPuzzleReviews.puzzleId })
                .from(lichessPuzzleReviews)
                .where(eq(lichessPuzzleReviews.puzzleId, lichessPuzzles.id)),
            ),
          ),
        )
        .returning({ id: lichessPuzzles.id });
      return removed.length;
    },
    count: async () => {
      const [row] = await db.select({ n: count() }).from(lichessPuzzles);
      return row?.n ?? 0;
    },
  };
}

export interface PuzzleRatingRow {
  rating: number;
  deviation: number;
  volatility: number;
  games: number;
}

export interface LichessTrainingRow {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  ratingDeviation: number;
  plays: number;
  themes: string[];
  status: 'new' | 'repeated' | 'improving' | 'fixed';
  timesSeen: number;
  timesFixed: number;
  card: unknown;
}

export interface LichessAttemptRow {
  puzzleId: string;
  themes: string[];
  success: boolean;
  hints: number;
  timeMs: number;
  at: Date;
  status: LichessTrainingRow['status'];
  nextDueAt: Date | null;
}

export interface LichessAttemptUpdate {
  success: boolean;
  timeMs: number;
  hints: number;
  status: LichessTrainingRow['status'];
  timesFixed: number;
  card: unknown;
  /** Null when the puzzle does not come back. */
  nextDueAt: Date | null;
  rating: PuzzleRatingRow;
}

export interface PickOptions {
  min: number;
  max: number;
  /** Where in the rating window the search starts, so players at one rating see different puzzles. */
  start: number;
  theme?: string;
}

export interface LichessTrainingRepo {
  rating(playerId: string): Promise<PuzzleRatingRow | null>;
  /** The failed puzzle due the longest, of this theme when given. */
  due(playerId: string, now: Date, theme?: string): Promise<LichessTrainingRow | null>;
  /** A puzzle the player never tried, the most popular among the next ones by rating. */
  pick(playerId: string, options: PickOptions): Promise<LichessTrainingRow | null>;
  puzzle(playerId: string, id: string): Promise<LichessTrainingRow | null>;
  recordAttempt(playerId: string, id: string, update: LichessAttemptUpdate): Promise<void>;
  /** Oldest first. */
  attemptsSince(playerId: string, since: Date): Promise<LichessAttemptRow[]>;
  dueCount(playerId: string, now: Date, theme?: string): Promise<number>;
  /** The source of the player's latest attempt at a puzzle of the training mix. */
  lastSource(playerId: string): Promise<string | null>;
}

// Candidates read from the rating index before the most popular one is chosen.
const PICK_WINDOW = 200;

const trainingColumns = {
  id: lichessPuzzles.id,
  fen: lichessPuzzles.fen,
  moves: lichessPuzzles.moves,
  rating: lichessPuzzles.rating,
  ratingDeviation: lichessPuzzles.ratingDeviation,
  plays: lichessPuzzles.plays,
  themes: lichessPuzzles.themes,
};

const fresh = { status: 'new' as const, timesSeen: 0, timesFixed: 0, card: null };

export function lichessTrainingRepo(db: Db): LichessTrainingRepo {
  const reviewed = (playerId: string) =>
    and(
      eq(lichessPuzzleReviews.puzzleId, lichessPuzzles.id),
      eq(lichessPuzzleReviews.playerId, playerId),
    );
  const dueWhere = (playerId: string, now: Date, theme?: string) =>
    and(
      eq(lichessPuzzleReviews.playerId, playerId),
      lte(lichessPuzzleReviews.nextDueAt, now),
      theme ? arrayContains(lichessPuzzles.themes, [theme]) : undefined,
    );
  const reviewColumns = {
    ...trainingColumns,
    status: lichessPuzzleReviews.status,
    timesSeen: lichessPuzzleReviews.timesSeen,
    timesFixed: lichessPuzzleReviews.timesFixed,
    card: lichessPuzzleReviews.card,
  };

  async function pickFrom(playerId: string, from: number, max: number, theme?: string) {
    const candidates = db
      .select({ ...trainingColumns, popularity: lichessPuzzles.popularity })
      .from(lichessPuzzles)
      .where(
        and(
          gte(lichessPuzzles.rating, from),
          lte(lichessPuzzles.rating, max),
          theme ? arrayContains(lichessPuzzles.themes, [theme]) : undefined,
          sql`not exists (select 1 from ${lichessPuzzleReviews} where ${reviewed(playerId)})`,
        ),
      )
      .orderBy(asc(lichessPuzzles.rating))
      .limit(PICK_WINDOW)
      .as('candidates');
    const [row] = await db
      .select({
        id: candidates.id,
        fen: candidates.fen,
        moves: candidates.moves,
        rating: candidates.rating,
        ratingDeviation: candidates.ratingDeviation,
        plays: candidates.plays,
        themes: candidates.themes,
      })
      .from(candidates)
      .orderBy(desc(candidates.popularity), desc(candidates.plays))
      .limit(1);
    return row ? { ...row, ...fresh } : null;
  }

  return {
    rating: async (playerId) => {
      const [row] = await db
        .select({
          rating: puzzleRatings.rating,
          deviation: puzzleRatings.deviation,
          volatility: puzzleRatings.volatility,
          games: puzzleRatings.games,
        })
        .from(puzzleRatings)
        .where(eq(puzzleRatings.playerId, playerId));
      return row ?? null;
    },
    due: async (playerId, now, theme) => {
      const [row] = await db
        .select(reviewColumns)
        .from(lichessPuzzleReviews)
        .innerJoin(lichessPuzzles, eq(lichessPuzzles.id, lichessPuzzleReviews.puzzleId))
        .where(dueWhere(playerId, now, theme))
        .orderBy(asc(lichessPuzzleReviews.nextDueAt))
        .limit(1);
      return row ?? null;
    },
    pick: async (playerId, { min, max, start, theme }) =>
      (await pickFrom(playerId, start, max, theme)) ??
      (start > min ? await pickFrom(playerId, min, start, theme) : null),
    puzzle: async (playerId, id) => {
      const [row] = await db
        .select({
          ...trainingColumns,
          status: sql<
            LichessTrainingRow['status']
          >`coalesce(${lichessPuzzleReviews.status}, 'new')`,
          timesSeen: sql<number>`coalesce(${lichessPuzzleReviews.timesSeen}, 0)`,
          timesFixed: sql<number>`coalesce(${lichessPuzzleReviews.timesFixed}, 0)`,
          card: lichessPuzzleReviews.card,
        })
        .from(lichessPuzzles)
        .leftJoin(lichessPuzzleReviews, reviewed(playerId))
        .where(eq(lichessPuzzles.id, id));
      return row ?? null;
    },
    recordAttempt: async (playerId, id, update) => {
      await db.transaction(async (tx) => {
        await tx.insert(puzzleAttempts).values({
          playerId,
          source: 'lichess',
          puzzleId: id,
          success: update.success,
          timeMs: update.timeMs,
          hints: update.hints,
        });
        const review = {
          status: update.status,
          timesFixed: update.timesFixed,
          card: update.card,
          nextDueAt: update.nextDueAt,
        };
        await tx
          .insert(lichessPuzzleReviews)
          .values({ playerId, puzzleId: id, timesSeen: 1, ...review })
          .onConflictDoUpdate({
            target: [lichessPuzzleReviews.playerId, lichessPuzzleReviews.puzzleId],
            set: { ...review, timesSeen: sql`${lichessPuzzleReviews.timesSeen} + 1` },
          });
        const rating = { ...update.rating, updatedAt: new Date() };
        await tx
          .insert(puzzleRatings)
          .values({ playerId, ...rating })
          .onConflictDoUpdate({ target: puzzleRatings.playerId, set: rating });
      });
    },
    attemptsSince: (playerId, since) =>
      db
        .select({
          puzzleId: puzzleAttempts.puzzleId,
          themes: lichessPuzzles.themes,
          success: puzzleAttempts.success,
          hints: puzzleAttempts.hints,
          timeMs: puzzleAttempts.timeMs,
          at: puzzleAttempts.at,
          status: lichessPuzzleReviews.status,
          nextDueAt: lichessPuzzleReviews.nextDueAt,
        })
        .from(puzzleAttempts)
        .innerJoin(lichessPuzzles, eq(lichessPuzzles.id, puzzleAttempts.puzzleId))
        .innerJoin(lichessPuzzleReviews, reviewed(playerId))
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            eq(puzzleAttempts.source, 'lichess'),
            gte(puzzleAttempts.at, since),
          ),
        )
        .orderBy(asc(puzzleAttempts.at)),
    dueCount: async (playerId, now, theme) => {
      const [row] = await db
        .select({ n: count() })
        .from(lichessPuzzleReviews)
        .innerJoin(lichessPuzzles, eq(lichessPuzzles.id, lichessPuzzleReviews.puzzleId))
        .where(dueWhere(playerId, now, theme));
      return row?.n ?? 0;
    },
    lastSource: async (playerId) => {
      const [row] = await db
        .select({ source: puzzleAttempts.source })
        .from(puzzleAttempts)
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            inArray(puzzleAttempts.source, ['mistake', 'chance', 'lichess']),
          ),
        )
        .orderBy(desc(puzzleAttempts.at))
        .limit(1);
      return row?.source ?? null;
    },
  };
}
