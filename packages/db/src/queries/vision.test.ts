import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { visionRepo } from './vision.js';

describe.skipIf(!testDatabaseUrl)('visionRepo', () => {
  it('keeps the best score, the last one and the plays per game', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'vision.t1', displayName: 'Vision', origin: 'sparring' })
        .returning({ id: players.id });
      const id = player!.id;
      const repo = visionRepo(db);
      expect(await repo.scores(id)).toEqual([]);

      expect(await repo.record(id, 'find-square', 12)).toEqual({
        game: 'find-square',
        best: 12,
        last: 12,
        plays: 1,
      });
      expect(await repo.record(id, 'find-square', 9)).toEqual({
        game: 'find-square',
        best: 12,
        last: 9,
        plays: 2,
      });
      await repo.record(id, 'knight-route', 4);
      const scores = await repo.scores(id);
      expect(scores.map((s) => [s.game, s.best, s.plays]).sort()).toEqual([
        ['find-square', 12, 2],
        ['knight-route', 4, 1],
      ]);
    }));
});
