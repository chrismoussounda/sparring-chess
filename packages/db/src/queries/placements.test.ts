import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { puzzleRatings } from '../schema/puzzles.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { placementRepo } from './placements.js';

const seed = (rating: number) => ({ rating, deviation: 250, volatility: 0.06 });

describe.skipIf(!testDatabaseUrl)('placementRepo', () => {
  it('keeps the newest check and seeds the puzzle rating until a puzzle is played', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'placement.t1', displayName: 'Placement', origin: 'sparring' })
        .returning({ id: players.id });
      const id = player!.id;
      const repo = placementRepo(db);
      const rating = async () =>
        (await db.select().from(puzzleRatings).where(eq(puzzleRatings.playerId, id)))[0];
      expect(await repo.last(id)).toBeNull();

      await repo.save(id, { version: 1, answers: [], result: { passed: 1 } }, seed(600));
      expect(await rating()).toMatchObject({ rating: 600, deviation: 250, games: 0 });
      await new Promise((resolve) => setTimeout(resolve, 5));
      await repo.save(id, { version: 1, answers: [], result: { passed: 3 } }, seed(800));
      expect((await repo.last(id))?.result).toEqual({ passed: 3 });
      expect((await rating())?.rating).toBe(800);

      await db.update(puzzleRatings).set({ games: 4, rating: 950 });
      await repo.save(id, { version: 1, answers: [], result: { passed: 0 } }, seed(500));
      expect((await rating())?.rating).toBe(950);
    }));
});
