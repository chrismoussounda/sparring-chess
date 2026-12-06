import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { gameRepo } from './games.js';

describe.skipIf(!testDatabaseUrl)('gameRepo.replaceGame', () => {
  const game = (playerId: string, pgn: string) => ({
    playerId,
    source: 'app' as const,
    externalId: '6d1f4b8e-2a3c-4e5f-8a9b-0c1d2e3f4a5c',
    pgn,
    white: 'rollback-bob',
    black: 'Sparring',
    result: '0-1' as const,
    playedAt: new Date(Date.UTC(2026, 11, 6, 9)),
    myColor: 'white' as const,
  });

  it('replaces a different game with the same id and keeps an identical one', () =>
    withRollback(async (db) => {
      const [bob] = await db
        .insert(players)
        .values({
          handle: 'rollback-bob',
          chesscomUsername: 'rollback-bob',
          displayName: 'rollback-bob',
        })
        .returning({ id: players.id });
      const repo = gameRepo(db);
      const stored = async () =>
        (await db.select().from(games).where(eq(games.playerId, bob!.id))).map((g) => g.pgn);

      expect(await repo.insertGames([game(bob!.id, '1. e4 e5 0-1')])).toBe(1);
      expect(await repo.replaceGame(game(bob!.id, '1. e4 e5 2. Nf3 Nc6 0-1'))).toBe(true);
      expect(await stored()).toEqual(['1. e4 e5 2. Nf3 Nc6 0-1']);
      expect(await repo.replaceGame(game(bob!.id, '1. e4 e5 2. Nf3 Nc6 0-1'))).toBe(false);
      expect(await stored()).toEqual(['1. e4 e5 2. Nf3 Nc6 0-1']);
    }));
});
