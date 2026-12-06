import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { adaptiveRepo } from './adaptive.js';

describe.skipIf(!testDatabaseUrl)('adaptiveRepo', () => {
  it('creates the level on the first change and passes the stored one after', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'adaptive.t1', displayName: 'Adaptive', origin: 'sparring' })
        .returning({ id: players.id });
      const id = player!.id;
      const repo = adaptiveRepo(db);
      expect(await repo.get(id)).toBeNull();

      const first = await repo.update(id, (current) => ({
        rating: 500,
        wins: (current?.wins ?? 0) + 1,
        losses: 0,
        streak: 1,
      }));
      expect(first).toEqual({
        previous: null,
        level: { rating: 500, wins: 1, losses: 0, streak: 1 },
      });
      const second = await repo.update(id, (current) => ({ ...current!, rating: 550, streak: 0 }));
      expect(second.previous).toEqual(first.level);
      expect(await repo.get(id)).toEqual({ rating: 550, wins: 1, losses: 0, streak: 0 });
    }));
});
