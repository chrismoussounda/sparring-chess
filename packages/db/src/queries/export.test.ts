import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import {
  analyses,
  games,
  imports,
  mistakeContexts,
  mistakes,
  moveReasons,
} from '../schema/games.js';
import { players } from '../schema/players.js';
import { dailyPlans } from '../schema/training.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { exportRepo } from './export.js';

async function seed(db: Db, username: string) {
  const [player] = await db
    .insert(players)
    .values({ handle: username, chesscomUsername: username, displayName: username })
    .returning({ id: players.id });
  const game = (externalId: string, playedAt: string, pgn: string) => ({
    playerId: player!.id,
    source: 'pgn' as const,
    externalId,
    pgn,
    white: username,
    black: 'b',
    result: '1-0',
    playedAt: new Date(playedAt),
    myColor: 'white' as const,
  });
  const [late, early] = await db
    .insert(games)
    .values([
      game(`${username}-late`, '2026-11-02T00:00:00Z', '[Event "late"]\n\n1. d4 1-0\n\n'),
      game(`${username}-early`, '2026-11-01T00:00:00Z', '[Event "early"]\n\n1. e4 1-0'),
    ])
    .returning({ id: games.id });
  await db.insert(analyses).values({
    gameId: early!.id,
    ply: 1,
    fen: 'start',
    moveUci: 'e2e4',
    multipv: [],
    classification: 'best',
    winBefore: 50,
    winAfter: 50,
    depth: 18,
  });
  const [mistake] = await db
    .insert(mistakes)
    .values({
      playerId: player!.id,
      gameId: late!.id,
      ply: 1,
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
    mistakeId: mistake!.id,
    openingMoves: ['d2d4'],
    whitePawns: '0',
    blackPawns: '0',
    materialSig: 'x',
    phase: 'opening',
    familyId: 'f',
  });
  await db.insert(moveReasons).values({
    gameId: early!.id,
    ply: 1,
    text: 'centre',
    comment: 'Good idea.',
    verdict: { class: 'best', best: null },
  });
  await db.insert(imports).values({ playerId: player!.id, source: 'chesscom', username });
  await db.insert(dailyPlans).values({ playerId: player!.id, day: '2026-11-02', items: [] });
  return player!.id;
}

describe.skipIf(!testDatabaseUrl)('exportRepo', () => {
  it('joins every PGN, oldest first', () =>
    withRollback(async (db) => {
      const id = await seed(db, 'export-test-a');
      await seed(db, 'export-test-b');
      expect(await exportRepo(db).pgn(id)).toBe(
        '[Event "early"]\n\n1. e4 1-0\n\n[Event "late"]\n\n1. d4 1-0\n',
      );
    }));

  it("returns only the player's rows, without the PGN or the account", () =>
    withRollback(async (db) => {
      const id = await seed(db, 'export-test-a');
      await seed(db, 'export-test-b');
      const data = await exportRepo(db).json(id);
      expect(data).toMatchObject({ format: 'sparring-export', version: 1 });
      expect(data.player).toMatchObject({ id, chesscomUsername: 'export-test-a' });
      expect(data.player).not.toHaveProperty('accountId');
      const { tables } = data;
      expect(tables.games).toHaveLength(2);
      expect(tables.games![0]).not.toHaveProperty('pgn');
      expect(tables.analyses).toMatchObject([{ moveUci: 'e2e4' }]);
      expect(tables.mistakes).toMatchObject([{ playerId: id, played: 'd2d4' }]);
      expect(tables.mistake_contexts).toMatchObject([{ familyId: 'f' }]);
      expect(tables.move_reasons).toMatchObject([{ ply: 1, text: 'centre' }]);
      expect(tables.imports).toMatchObject([{ source: 'chesscom', username: 'export-test-a' }]);
      expect(tables.daily_plans).toMatchObject([{ day: '2026-11-02' }]);
      expect(tables.goals).toEqual([]);
      expect(Object.keys(tables)).not.toContain('device_tokens');
    }));
});
