import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { puzzleAttempts } from '../schema/games.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { lichessTrainingRepo } from './puzzles.js';

describe.skipIf(!testDatabaseUrl)('lichessTrainingRepo.lastSource', () => {
  it('ignores endgame and opening attempts so own and Lichess puzzles keep alternating', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-test-player',
          chesscomUsername: 'rollback-test-player',
          displayName: 'rollback-test-player',
        })
        .returning({ id: players.id });
      const repo = lichessTrainingRepo(db);
      expect(await repo.lastSource(player!.id)).toBeNull();

      const attempt = (source: 'mistake' | 'lichess' | 'endgame' | 'opening', minute: number) => ({
        playerId: player!.id,
        source,
        puzzleId: `${source}-${minute}`,
        success: true,
        timeMs: 1000,
        at: new Date(Date.UTC(2026, 0, 1, 12, minute)),
      });
      await db.insert(puzzleAttempts).values([attempt('lichess', 1), attempt('endgame', 2)]);
      expect(await repo.lastSource(player!.id)).toBe('lichess');
      await db.insert(puzzleAttempts).values([attempt('mistake', 3), attempt('opening', 4)]);
      expect(await repo.lastSource(player!.id)).toBe('mistake');
    }));
});
