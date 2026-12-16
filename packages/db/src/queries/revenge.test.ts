import { describe, expect, it } from 'vitest';
import { analyses, games, mistakeContexts, mistakes } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { revengeRepo } from './revenge.js';

describe.skipIf(!testDatabaseUrl)('revengeRepo.candidates', () => {
  it('offers one mistake of each kind, the one due first', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'rollback-rev', displayName: 'rollback-rev' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const [game] = await db
        .insert(games)
        .values({
          playerId,
          source: 'pgn',
          externalId: 'rev-1',
          pgn: '1. e4 1-0',
          white: 'rollback-rev',
          black: 'b',
          result: '1-0',
          playedAt: new Date('2026-11-01T00:00:00Z'),
          myColor: 'white',
        })
        .returning({ id: games.id });
      const mistake = async (
        ply: number,
        familyId: string,
        due: Date | null,
        timesSeen: number,
      ) => {
        const [row] = await db
          .insert(mistakes)
          .values({
            playerId,
            gameId: game!.id,
            ply,
            fen: 'start',
            played: 'd2d4',
            best: 'e2e4',
            bestLine: ['e2e4'],
            classification: 'blunder',
            drop: 30,
            phase: 'opening',
          })
          .returning({ id: mistakes.id });
        await db.insert(mistakeContexts).values({
          mistakeId: row!.id,
          openingMoves: [],
          whitePawns: '0',
          blackPawns: '0',
          materialSig: 'x',
          phase: 'opening',
          familyId,
          timesSeen,
          nextDueAt: due,
        });
        return row!.id;
      };
      await mistake(1, 'fork', new Date('2026-12-05T00:00:00Z'), 3);
      const dueFork = await mistake(3, 'fork', new Date('2026-12-01T00:00:00Z'), 3);
      await mistake(5, 'fork', new Date('2026-12-03T00:00:00Z'), 3);
      const pin = await mistake(7, 'pin', null, 1);
      await db.insert(analyses).values({
        gameId: game!.id,
        ply: 3,
        fen: 'start',
        moveUci: 'd2d4',
        multipv: [],
        classification: 'blunder',
        winBefore: 72,
        winAfter: 40,
        depth: 14,
      });

      const rows = await revengeRepo(db).candidates(playerId, 10);
      expect(rows.map((r) => [r.mistakeId, r.winBefore])).toEqual([
        [pin, null],
        [dueFork, 72],
      ]);
      expect(await revengeRepo(db).candidates(playerId, 1)).toHaveLength(1);
    }));
});
