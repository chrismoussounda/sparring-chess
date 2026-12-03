import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, mistakes } from '../schema/games.js';
import { puzzleRatings } from '../schema/puzzles.js';

export interface ProgressGameRow {
  id: string;
  playedAt: Date;
  source: 'app' | 'chesscom' | 'lichess' | 'pgn';
  timeClass: string | null;
  outcome: 'win' | 'draw' | 'loss';
  rating: number | null;
  accuracy: number | null;
  blunders: number | null;
}

export interface ProgressRepo {
  /** The newest games, oldest first. */
  games(playerId: string, limit: number): Promise<ProgressGameRow[]>;
  puzzleRating(playerId: string): Promise<{ rating: number; games: number } | null>;
}

export function progressRepo(db: Db): ProgressRepo {
  const white = sql`${games.myColor} = 'white'`;
  return {
    async games(playerId, limit) {
      const blunders = db
        .select({ n: sql<number>`count(*)::int` })
        .from(mistakes)
        .where(and(eq(mistakes.gameId, games.id), eq(mistakes.classification, 'blunder')));
      const rows = await db
        .select({
          id: games.id,
          playedAt: games.playedAt,
          source: games.source,
          timeClass: games.timeClass,
          outcome: sql<ProgressGameRow['outcome']>`case
            when ${games.result} = '1/2-1/2' then 'draw'
            when (${games.result} = '1-0') = (${white}) then 'win'
            else 'loss' end`,
          // A PGN upload's ratings may come from any site, so only the two synced sites count.
          rating: sql<number | null>`case when ${games.source} in ('chesscom', 'lichess')
            then case when ${white} then ${games.whiteRating} else ${games.blackRating} end end`,
          accuracy: sql<
            number | null
          >`case when ${white} then ${games.whiteAccuracy} else ${games.blackAccuracy} end`,
          blunders: sql<
            number | null
          >`case when ${games.analysisStatus} = 'done' then (${blunders}) end`,
        })
        .from(games)
        .where(eq(games.playerId, playerId))
        .orderBy(desc(games.playedAt))
        .limit(limit);
      return rows.reverse();
    },
    async puzzleRating(playerId) {
      const [row] = await db
        .select({ rating: puzzleRatings.rating, games: puzzleRatings.games })
        .from(puzzleRatings)
        .where(eq(puzzleRatings.playerId, playerId));
      return row ?? null;
    },
  };
}
