import { desc, eq } from 'drizzle-orm';
import type { Db } from '../client.js';
import { thinkingRuns } from '../schema/games.js';

export interface ThinkingRunRow {
  source: 'revenge' | 'repeat' | 'puzzle' | 'chance' | 'blunder';
  fen: string;
  scores: Record<string, number | null>;
  guided: boolean;
}

export interface ThinkingRepo {
  record(playerId: string, run: ThinkingRunRow): Promise<void>;
  /** The scores of the player's latest runs, newest first. */
  recentScores(playerId: string, limit: number): Promise<Record<string, number | null>[]>;
}

export function thinkingRepo(db: Db): ThinkingRepo {
  return {
    async record(playerId, run) {
      await db.insert(thinkingRuns).values({ playerId, ...run });
    },
    async recentScores(playerId, limit) {
      const rows = await db
        .select({ scores: thinkingRuns.scores })
        .from(thinkingRuns)
        .where(eq(thinkingRuns.playerId, playerId))
        .orderBy(desc(thinkingRuns.at))
        .limit(limit);
      return rows.map((r) => r.scores as Record<string, number | null>);
    },
  };
}
