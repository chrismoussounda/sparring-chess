import { eq, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { visionScores } from '../schema/vision.js';

export interface VisionScoreRow {
  game: string;
  best: number;
  last: number;
  plays: number;
}

export interface VisionRepo {
  scores(playerId: string): Promise<VisionScoreRow[]>;
  /** Keeps the best score, the last one and the number of plays. */
  record(playerId: string, game: string, score: number): Promise<VisionScoreRow>;
}

export function visionRepo(db: Db): VisionRepo {
  const columns = {
    game: visionScores.game,
    best: visionScores.best,
    last: visionScores.last,
    plays: visionScores.plays,
  };
  return {
    scores: (playerId) =>
      db.select(columns).from(visionScores).where(eq(visionScores.playerId, playerId)),
    async record(playerId, game, score) {
      const now = new Date();
      const [row] = await db
        .insert(visionScores)
        .values({ playerId, game, best: score, last: score, updatedAt: now })
        .onConflictDoUpdate({
          target: [visionScores.playerId, visionScores.game],
          set: {
            best: sql`greatest(${visionScores.best}, ${score})`,
            last: score,
            plays: sql`${visionScores.plays} + 1`,
            updatedAt: now,
          },
        })
        .returning(columns);
      return row!;
    },
  };
}
