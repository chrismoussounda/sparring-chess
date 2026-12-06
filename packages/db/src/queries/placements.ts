import { desc, eq } from 'drizzle-orm';
import type { Db } from '../client.js';
import { placements } from '../schema/placements.js';
import { puzzleRatings } from '../schema/puzzles.js';

export interface PlacementRow {
  version: number;
  result: unknown;
  finishedAt: Date;
}

export interface PuzzleRatingSeed {
  rating: number;
  deviation: number;
  volatility: number;
}

export interface PlacementRepo {
  last(playerId: string): Promise<PlacementRow | null>;
  /** Stores a finished check; the puzzle rating is seeded only before the first puzzle. */
  save(
    playerId: string,
    placement: { version: number; answers: unknown; result: unknown },
    puzzleRating: PuzzleRatingSeed,
  ): Promise<PlacementRow>;
}

export function placementRepo(db: Db): PlacementRepo {
  const columns = {
    version: placements.version,
    result: placements.result,
    finishedAt: placements.finishedAt,
  };
  return {
    async last(playerId) {
      const [row] = await db
        .select(columns)
        .from(placements)
        .where(eq(placements.playerId, playerId))
        .orderBy(desc(placements.finishedAt))
        .limit(1);
      return row ?? null;
    },
    save: (playerId, placement, puzzleRating) =>
      db.transaction(async (tx) => {
        const [row] = await tx
          .insert(placements)
          .values({ playerId, ...placement, finishedAt: new Date() })
          .returning(columns);
        const seed = { ...puzzleRating, games: 0, updatedAt: new Date() };
        await tx
          .insert(puzzleRatings)
          .values({ playerId, ...seed })
          .onConflictDoUpdate({
            target: puzzleRatings.playerId,
            set: seed,
            setWhere: eq(puzzleRatings.games, 0),
          });
        return row!;
      }),
  };
}
