import { asc, eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { endgameMistakes } from '../schema/endgames.js';
import { games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import {
  ENDGAME_SCAN_MAX_FAILURES,
  endgameScanStore,
  type EndgameMistakeInsert,
} from './endgames.js';

const mistake = (ply: number, best: string): EndgameMistakeInsert => ({
  ply,
  fen: '4k3/6KP/8/8/8/8/7p/8 w - - 0 1',
  played: 'g7g8',
  best,
  before: 'win',
  after: 'draw',
  pieces: 4,
});

describe.skipIf(!testDatabaseUrl)('endgameScanStore.saveScan', () => {
  it('replaces the mistakes of a re-analysed game, keeping the progress of those it still has', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-test-player',
          chesscomUsername: 'rollback-test-player',
          displayName: 'rollback-test-player',
        })
        .returning({ id: players.id });
      const [row] = await db
        .insert(games)
        .values({
          playerId: player!.id,
          source: 'pgn',
          externalId: 'rollback-test-game',
          pgn: '',
          white: 'a',
          black: 'b',
          result: '1-0',
          playedAt: new Date(),
          myColor: 'white',
        })
        .returning({ id: games.id });
      const game = { id: row!.id, playerId: player!.id, myColor: 'white' as const };
      const store = endgameScanStore(db);
      const saved = () =>
        db
          .select({
            ply: endgameMistakes.ply,
            best: endgameMistakes.best,
            timesSeen: endgameMistakes.timesSeen,
          })
          .from(endgameMistakes)
          .where(eq(endgameMistakes.gameId, game.id))
          .orderBy(asc(endgameMistakes.ply));

      await store.saveScan(game, [mistake(81, 'h7h8q'), mistake(91, 'h7h8q')]);
      await db
        .update(endgameMistakes)
        .set({ timesSeen: 2 })
        .where(eq(endgameMistakes.gameId, game.id));

      await store.saveScan(game, [mistake(81, 'h7h8r')]);
      expect(await saved()).toEqual([{ ply: 81, best: 'h7h8r', timesSeen: 2 }]);

      await store.saveScan(game, []);
      expect(await saved()).toEqual([]);
    }));
});

describe.skipIf(!testDatabaseUrl)('endgameScanStore.failScan', () => {
  it('puts a game that failed after the others and leaves it after a few failures', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-test-player',
          chesscomUsername: 'rollback-test-player',
          displayName: 'rollback-test-player',
        })
        .returning({ id: players.id });
      const playerId = player!.id;
      const rows = await db
        .insert(games)
        .values(
          ['newer', 'older'].map((externalId, i) => ({
            playerId,
            source: 'pgn' as const,
            externalId,
            pgn: '',
            white: 'a',
            black: 'b',
            result: '1-0',
            playedAt: new Date(Date.UTC(2026, 0, 2 - i)),
            myColor: 'white' as const,
            analysisStatus: 'done' as const,
          })),
        )
        .returning({ id: games.id, externalId: games.externalId });
      const id = (externalId: string) => rows.find((r) => r.externalId === externalId)!.id;
      const store = endgameScanStore(db);
      const pending = async () =>
        (await store.pendingGames(playerId, 10)).map(
          (g) => rows.find((r) => r.id === g.id)!.externalId,
        );
      const newer = { id: id('newer'), playerId, myColor: 'white' as const };

      expect(await pending()).toEqual(['newer', 'older']);
      await store.failScan(newer);
      expect(await pending()).toEqual(['older', 'newer']);

      for (let i = 1; i < ENDGAME_SCAN_MAX_FAILURES; i += 1) await store.failScan(newer);
      expect(await pending()).toEqual(['older']);
      await store.saveScan({ ...newer, id: id('older') }, []);
      expect(await store.playersToScan()).not.toContain(playerId);
    }));
});
