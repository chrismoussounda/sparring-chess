import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { analyses, engineCache, games } from '../schema/games.js';

export type AnalysisRow = typeof analyses.$inferInsert;

export interface PendingGame {
  id: string;
  pgn: string;
  myColor: 'white' | 'black';
  timeControl: string | null;
  source: 'app' | 'chesscom' | 'lichess' | 'pgn';
  whiteRating: number | null;
  blackRating: number | null;
}

export interface AnalysisStore {
  claimNextGame(playerId: string): Promise<PendingGame | null>;
  hasPendingGames(playerId: string): Promise<boolean>;
  analysedCount(playerId: string): Promise<number>;
  saveAnalysis(
    gameId: string,
    rows: AnalysisRow[],
    accuracy: { white: number | null; black: number | null },
  ): Promise<void>;
  failGame(gameId: string): Promise<void>;
  /**
   * Puts games left running by a stopped worker back to pending, and returns every player with
   * pending games, whose jobs may be gone (a queue reset, a lost job).
   */
  resetRunning(): Promise<string[]>;
  cached(key: string): Promise<unknown>;
  cache(key: string, value: unknown): Promise<void>;
}

export function analysisStore(db: Db): AnalysisStore {
  return {
    async claimNextGame(playerId) {
      return db.transaction(async (tx) => {
        const [next] = await tx
          .select({
            id: games.id,
            pgn: games.pgn,
            myColor: games.myColor,
            timeControl: games.timeControl,
            source: games.source,
            whiteRating: games.whiteRating,
            blackRating: games.blackRating,
          })
          .from(games)
          .where(and(eq(games.playerId, playerId), eq(games.analysisStatus, 'pending')))
          .orderBy(desc(games.playedAt))
          .limit(1)
          .for('update', { skipLocked: true });
        if (!next) return null;
        await tx.update(games).set({ analysisStatus: 'running' }).where(eq(games.id, next.id));
        return next;
      });
    },
    async hasPendingGames(playerId) {
      const [row] = await db
        .select({ id: games.id })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.analysisStatus, 'pending')))
        .limit(1);
      return !!row;
    },
    async analysedCount(playerId) {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.analysisStatus, 'done')));
      return row?.n ?? 0;
    },
    async saveAnalysis(gameId, rows, accuracy) {
      await db.transaction(async (tx) => {
        await tx.delete(analyses).where(eq(analyses.gameId, gameId));
        if (rows.length > 0) await tx.insert(analyses).values(rows);
        await tx
          .update(games)
          .set({
            analysisStatus: 'done',
            whiteAccuracy: accuracy.white,
            blackAccuracy: accuracy.black,
            analysedAt: sql`now()`,
            endgamesScanned: false,
            endgameScanFailures: 0,
          })
          .where(eq(games.id, gameId));
      });
    },
    async failGame(gameId) {
      await db.update(games).set({ analysisStatus: 'failed' }).where(eq(games.id, gameId));
    },
    async resetRunning() {
      await db
        .update(games)
        .set({ analysisStatus: 'pending' })
        .where(inArray(games.analysisStatus, ['running']));
      const rows = await db
        .selectDistinct({ playerId: games.playerId })
        .from(games)
        .where(eq(games.analysisStatus, 'pending'));
      return rows.map((r) => r.playerId);
    },
    async cached(key) {
      const [row] = await db
        .select({ result: engineCache.result })
        .from(engineCache)
        .where(eq(engineCache.key, key));
      return row?.result;
    },
    async cache(key, value) {
      await db.insert(engineCache).values({ key, result: value }).onConflictDoNothing();
    },
  };
}
