import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { learnSyncs, lessonPositions, lessonProgress } from '../schema/lessons.js';
import type { EndgameReviewState, EndgameStatus } from './endgames.js';

export interface LessonProgressRow {
  lessonId: string;
  best: number;
  attempts: number;
  passedAt: Date | null;
}

export interface LessonPositionRow extends EndgameReviewState {
  idx: number;
}

export interface LessonPositionReview {
  idx: number;
  status: EndgameStatus;
  timesFixed: number;
  card: unknown;
  nextDueAt: Date;
}

export interface LessonRun {
  right: number;
  passed: boolean;
  positions: LessonPositionReview[];
}

export interface LessonRepo {
  progress(playerId: string): Promise<LessonProgressRow[]>;
  positions(playerId: string, lessonId: string): Promise<LessonPositionRow[]>;
  /** Keeps the best score and the first pass. */
  record(playerId: string, lessonId: string, run: LessonRun): Promise<LessonProgressRow>;
  synced(playerId: string, syncIds: readonly string[]): Promise<Set<string>>;
  markSynced(playerId: string, syncId: string): Promise<void>;
}

export function lessonRepo(db: Db): LessonRepo {
  const progressColumns = {
    lessonId: lessonProgress.lessonId,
    best: lessonProgress.best,
    attempts: lessonProgress.attempts,
    passedAt: lessonProgress.passedAt,
  };
  return {
    progress: (playerId) =>
      db.select(progressColumns).from(lessonProgress).where(eq(lessonProgress.playerId, playerId)),
    positions: (playerId, lessonId) =>
      db
        .select({
          idx: lessonPositions.idx,
          status: lessonPositions.status,
          timesSeen: lessonPositions.timesSeen,
          timesFixed: lessonPositions.timesFixed,
          card: lessonPositions.card,
          nextDueAt: lessonPositions.nextDueAt,
        })
        .from(lessonPositions)
        .where(and(eq(lessonPositions.playerId, playerId), eq(lessonPositions.lessonId, lessonId)))
        .orderBy(asc(lessonPositions.idx)),
    record: (playerId, lessonId, run) =>
      db.transaction(async (tx) => {
        const now = new Date();
        const passedAt = run.passed ? now : null;
        const [row] = await tx
          .insert(lessonProgress)
          .values({ playerId, lessonId, best: run.right, attempts: 1, passedAt, updatedAt: now })
          .onConflictDoUpdate({
            target: [lessonProgress.playerId, lessonProgress.lessonId],
            set: {
              best: sql`greatest(${lessonProgress.best}, ${run.right})`,
              attempts: sql`${lessonProgress.attempts} + 1`,
              passedAt: sql`coalesce(${lessonProgress.passedAt}, ${passedAt?.toISOString() ?? null}::timestamptz)`,
              updatedAt: now,
            },
          })
          .returning(progressColumns);
        for (const { idx, ...review } of run.positions) {
          await tx
            .insert(lessonPositions)
            .values({ playerId, lessonId, idx, ...review, timesSeen: 1 })
            .onConflictDoUpdate({
              target: [lessonPositions.playerId, lessonPositions.lessonId, lessonPositions.idx],
              set: { ...review, timesSeen: sql`${lessonPositions.timesSeen} + 1` },
            });
        }
        return row!;
      }),
    async synced(playerId, syncIds) {
      if (syncIds.length === 0) return new Set();
      const rows = await db
        .select({ syncId: learnSyncs.syncId })
        .from(learnSyncs)
        .where(and(eq(learnSyncs.playerId, playerId), inArray(learnSyncs.syncId, [...syncIds])));
      return new Set(rows.map((r) => r.syncId));
    },
    async markSynced(playerId, syncId) {
      await db.insert(learnSyncs).values({ playerId, syncId }).onConflictDoNothing();
    },
  };
}
