import { count, lt, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { lichessPuzzles } from '../schema/puzzles.js';

export type LichessPuzzleRow = typeof lichessPuzzles.$inferInsert;

export interface LichessPuzzleStore {
  save(rows: LichessPuzzleRow[]): Promise<void>;
  /** Deletes the puzzles an import started at `importedAt` did not see; returns how many. */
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
        .where(lt(lichessPuzzles.importedAt, importedAt))
        .returning({ id: lichessPuzzles.id });
      return removed.length;
    },
    count: async () => {
      const [row] = await db.select({ n: count() }).from(lichessPuzzles);
      return row?.n ?? 0;
    },
  };
}
