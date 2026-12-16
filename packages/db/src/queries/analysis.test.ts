import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { analysisStore } from './analysis.js';

describe.skipIf(!testDatabaseUrl)('analysisStore.resetRunning', () => {
  it('puts running games back to pending and names every player with pending games', () =>
    withRollback(async (db) => {
      const player = async (handle: string) => {
        const [row] = await db
          .insert(players)
          .values({ handle, displayName: handle, origin: 'sparring' })
          .returning({ id: players.id });
        return row!.id;
      };
      const game = (
        playerId: string,
        n: number,
        analysisStatus: 'pending' | 'running' | 'done',
      ) => ({
        playerId,
        source: 'app' as const,
        externalId: `reset-running-${n}`,
        pgn: '1. e4 e5 0-1',
        white: 'a',
        black: 'b',
        result: '0-1' as const,
        playedAt: new Date(Date.UTC(2026, 11, 16)),
        myColor: 'white' as const,
        analysisStatus,
      });
      const [ann, bob, cid] = [
        await player('reset.ann'),
        await player('reset.bob'),
        await player('reset.cid'),
      ];
      await db
        .insert(games)
        .values([game(ann, 1, 'running'), game(bob, 2, 'pending'), game(cid, 3, 'done')]);

      const queued = await analysisStore(db).resetRunning();

      expect(queued).toEqual(expect.arrayContaining([ann, bob]));
      expect(queued).not.toContain(cid);
      const [annGame] = await db.select().from(games).where(eq(games.playerId, ann));
      expect(annGame?.analysisStatus).toBe('pending');
    }));
});
