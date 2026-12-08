import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { guideRepo } from './guide.js';

describe.skipIf(!testDatabaseUrl)('guideRepo', () => {
  it('finds the kinds whose last answers were all right', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'guide.t1', displayName: 'Guide', origin: 'sparring' })
        .returning({ id: players.id });
      const id = player!.id;
      const repo = guideRepo(db);
      expect(await repo.mastered(id, 3)).toEqual([]);

      for (const correct of [false, true, true, true]) await repo.record(id, 'free', correct);
      for (const correct of [true, true]) await repo.record(id, 'king', correct);
      for (const correct of [true, true, true, false]) await repo.record(id, 'threat', correct);
      expect(await repo.mastered(id, 3)).toEqual(['free']);
      expect((await repo.mastered(id, 2)).sort()).toEqual(['free', 'king']);
    }));
});
