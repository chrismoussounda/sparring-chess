import { and, asc, desc, eq, lt, lte, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { endgameLessons, endgameMistakes } from '../schema/endgames.js';
import { analyses, games, puzzleAttempts } from '../schema/games.js';

export type EndgameMistakeInsert = Pick<
  typeof endgameMistakes.$inferInsert,
  'ply' | 'fen' | 'played' | 'best' | 'before' | 'after' | 'pieces'
>;

export interface EndgameScanGame {
  id: string;
  playerId: string;
  myColor: 'white' | 'black';
}

export interface EndgameScanPly {
  ply: number;
  fen: string;
  moveUci: string;
  /** The mover's win chance in percent, before and after the move. */
  winBefore: number;
  winAfter: number;
}

/** Scans of a game that gave up; past them the game is left until it is analysed again. */
export const ENDGAME_SCAN_MAX_FAILURES = 3;

export interface EndgameScanStore {
  /** Analysed games whose endgames were not looked at yet, the latest first, failed ones last. */
  pendingGames(playerId: string, limit: number): Promise<EndgameScanGame[]>;
  /** The player's moves in the game, in order. */
  plies(game: EndgameScanGame): Promise<EndgameScanPly[]>;
  saveScan(game: EndgameScanGame, mistakes: EndgameMistakeInsert[]): Promise<void>;
  failScan(game: EndgameScanGame): Promise<void>;
  /** Players with analysed games left to scan. */
  playersToScan(): Promise<string[]>;
}

const scanPending = and(
  eq(games.analysisStatus, 'done'),
  eq(games.endgamesScanned, false),
  lt(games.endgameScanFailures, ENDGAME_SCAN_MAX_FAILURES),
);

export function endgameScanStore(db: Db): EndgameScanStore {
  return {
    pendingGames: (playerId, limit) =>
      db
        .select({ id: games.id, playerId: games.playerId, myColor: games.myColor })
        .from(games)
        .where(and(eq(games.playerId, playerId), scanPending))
        .orderBy(asc(games.endgameScanFailures), desc(games.playedAt))
        .limit(limit),
    plies: (game) =>
      db
        .select({
          ply: analyses.ply,
          fen: analyses.fen,
          moveUci: analyses.moveUci,
          winBefore: analyses.winBefore,
          winAfter: analyses.winAfter,
        })
        .from(analyses)
        .where(
          and(
            eq(analyses.gameId, game.id),
            sql`split_part(${analyses.fen}, ' ', 2) = ${game.myColor === 'white' ? 'w' : 'b'}`,
          ),
        )
        .orderBy(asc(analyses.ply)),
    // A re-analysed game is scanned again: mistakes it no longer has go, the ones it keeps keep
    // their review progress.
    saveScan: async (game, mistakes) => {
      await db.transaction(async (tx) => {
        await tx.delete(endgameMistakes).where(
          and(
            eq(endgameMistakes.gameId, game.id),
            notInArray(
              endgameMistakes.ply,
              mistakes.map((m) => m.ply),
            ),
          ),
        );
        if (mistakes.length > 0) {
          await tx
            .insert(endgameMistakes)
            .values(mistakes.map((m) => ({ ...m, playerId: game.playerId, gameId: game.id })))
            .onConflictDoUpdate({
              target: [endgameMistakes.gameId, endgameMistakes.ply],
              set: {
                fen: sql`excluded.fen`,
                played: sql`excluded.played`,
                best: sql`excluded.best`,
                before: sql`excluded.before`,
                after: sql`excluded.after`,
                pieces: sql`excluded.pieces`,
              },
            });
        }
        await tx
          .update(games)
          .set({ endgamesScanned: true, endgameScanFailures: 0 })
          .where(eq(games.id, game.id));
      });
    },
    failScan: async (game) => {
      await db
        .update(games)
        .set({ endgameScanFailures: sql`${games.endgameScanFailures} + 1` })
        .where(eq(games.id, game.id));
    },
    playersToScan: async () => {
      const rows = await db
        .selectDistinct({ playerId: games.playerId })
        .from(games)
        .where(scanPending);
      return rows.map((r) => r.playerId);
    },
  };
}

export type EndgameStatus = 'new' | 'repeated' | 'improving' | 'fixed';

export interface EndgameReviewState {
  status: EndgameStatus;
  timesSeen: number;
  timesFixed: number;
  card: unknown;
  nextDueAt: Date | null;
}

export interface EndgameLessonRow extends EndgameReviewState {
  lessonId: string;
  completedAt: Date | null;
}

export interface EndgameMistakeRow extends EndgameReviewState {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  before: 'win' | 'draw';
  after: 'draw' | 'loss';
  pieces: number;
  white: string;
  black: string;
  myColor: 'white' | 'black';
  playedAt: Date;
}

export interface EndgameAttempt {
  success: boolean;
  timeMs: number;
  hints: number;
  status: EndgameStatus;
  timesFixed: number;
  card: unknown;
  nextDueAt: Date;
}

export interface EndgameRepo {
  lessons(playerId: string): Promise<EndgameLessonRow[]>;
  lesson(playerId: string, lessonId: string): Promise<EndgameLessonRow | null>;
  recordLesson(playerId: string, lessonId: string, attempt: EndgameAttempt): Promise<void>;
  /** The player's own endgame mistakes: due ones first, then the newest. */
  mistakes(playerId: string): Promise<EndgameMistakeRow[]>;
  mistake(playerId: string, id: string): Promise<EndgameMistakeRow | null>;
  recordMistake(playerId: string, id: string, attempt: EndgameAttempt): Promise<void>;
  /** Lessons and own endgames due for review, plus own endgames never tried. */
  waiting(playerId: string, now: Date): Promise<{ due: number; unseen: number }>;
}

const reviewSelection = <T extends typeof endgameLessons | typeof endgameMistakes>(table: T) => ({
  status: table.status,
  timesSeen: table.timesSeen,
  timesFixed: table.timesFixed,
  card: table.card,
  nextDueAt: table.nextDueAt,
});

const mistakeSelection = {
  id: endgameMistakes.id,
  gameId: endgameMistakes.gameId,
  ply: endgameMistakes.ply,
  fen: endgameMistakes.fen,
  played: endgameMistakes.played,
  best: endgameMistakes.best,
  before: endgameMistakes.before,
  after: endgameMistakes.after,
  pieces: endgameMistakes.pieces,
  white: games.white,
  black: games.black,
  myColor: games.myColor,
  playedAt: games.playedAt,
  ...reviewSelection(endgameMistakes),
};

export function endgameRepo(db: Db): EndgameRepo {
  const lessonSelection = {
    lessonId: endgameLessons.lessonId,
    completedAt: endgameLessons.completedAt,
    ...reviewSelection(endgameLessons),
  };
  const logAttempt = (
    tx: Pick<Db, 'insert'>,
    playerId: string,
    puzzleId: string,
    attempt: EndgameAttempt,
  ) =>
    tx.insert(puzzleAttempts).values({
      playerId,
      source: 'endgame',
      puzzleId,
      success: attempt.success,
      timeMs: attempt.timeMs,
      hints: attempt.hints,
    });
  const review = (attempt: EndgameAttempt) => ({
    status: attempt.status,
    timesFixed: attempt.timesFixed,
    card: attempt.card,
    nextDueAt: attempt.nextDueAt,
  });

  return {
    lessons: (playerId) =>
      db.select(lessonSelection).from(endgameLessons).where(eq(endgameLessons.playerId, playerId)),
    lesson: async (playerId, lessonId) => {
      const [row] = await db
        .select(lessonSelection)
        .from(endgameLessons)
        .where(and(eq(endgameLessons.playerId, playerId), eq(endgameLessons.lessonId, lessonId)));
      return row ?? null;
    },
    recordLesson: async (playerId, lessonId, attempt) => {
      const completedAt = attempt.success ? new Date() : null;
      await db.transaction(async (tx) => {
        await tx
          .insert(endgameLessons)
          .values({ playerId, lessonId, ...review(attempt), timesSeen: 1, completedAt })
          .onConflictDoUpdate({
            target: [endgameLessons.playerId, endgameLessons.lessonId],
            set: {
              ...review(attempt),
              timesSeen: sql`${endgameLessons.timesSeen} + 1`,
              completedAt: sql`coalesce(${endgameLessons.completedAt}, ${completedAt?.toISOString() ?? null}::timestamptz)`,
            },
          });
        await logAttempt(tx, playerId, `lesson:${lessonId}`, attempt);
      });
    },
    mistakes: (playerId) =>
      db
        .select(mistakeSelection)
        .from(endgameMistakes)
        .innerJoin(games, eq(games.id, endgameMistakes.gameId))
        .where(eq(endgameMistakes.playerId, playerId))
        .orderBy(sql`${endgameMistakes.nextDueAt} asc nulls last`, desc(games.playedAt)),
    mistake: async (playerId, id) => {
      const [row] = await db
        .select(mistakeSelection)
        .from(endgameMistakes)
        .innerJoin(games, eq(games.id, endgameMistakes.gameId))
        .where(and(eq(endgameMistakes.playerId, playerId), eq(endgameMistakes.id, id)));
      return row ?? null;
    },
    recordMistake: async (playerId, id, attempt) => {
      await db.transaction(async (tx) => {
        await tx
          .update(endgameMistakes)
          .set({ ...review(attempt), timesSeen: sql`${endgameMistakes.timesSeen} + 1` })
          .where(and(eq(endgameMistakes.playerId, playerId), eq(endgameMistakes.id, id)));
        await logAttempt(tx, playerId, id, attempt);
      });
    },
    waiting: async (playerId, now) => {
      const count = sql<number>`count(*)`.mapWith(Number);
      const [[lessons], [own]] = await Promise.all([
        db
          .select({ due: count })
          .from(endgameLessons)
          .where(and(eq(endgameLessons.playerId, playerId), lte(endgameLessons.nextDueAt, now))),
        db
          .select({
            due: sql<number>`count(*) filter (where ${endgameMistakes.nextDueAt} <= ${now.toISOString()}::timestamptz)`.mapWith(
              Number,
            ),
            unseen: sql<number>`count(*) filter (where ${endgameMistakes.timesSeen} = 0)`.mapWith(
              Number,
            ),
          })
          .from(endgameMistakes)
          .where(eq(endgameMistakes.playerId, playerId)),
      ]);
      return { due: (lessons?.due ?? 0) + (own?.due ?? 0), unseen: own?.unseen ?? 0 };
    },
  };
}
