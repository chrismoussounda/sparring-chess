import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { lessonProgress } from '../schema/lessons.js';
import { players } from '../schema/players.js';
import { botGames } from '../schema/training.js';
import { visionScores } from '../schema/vision.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { playerRepo } from './players.js';
import { trainingRepo } from './training.js';

describe.skipIf(!testDatabaseUrl)('trainingRepo.recordBotGame', () => {
  const sessionId = '6d1f4b8e-2a3c-4e5f-8a9b-0c1d2e3f4a5b';
  const timeout = {
    sessionId,
    result: 'loss' as const,
    reason: 'timeout',
    plies: 20,
    revenge: false,
    opportunity: false,
    imitate: false,
  };
  const offline = {
    ...timeout,
    result: 'win' as const,
    reason: 'checkmate',
    plies: 41,
    endedAt: new Date(Date.UTC(2026, 11, 1, 9, 30)),
  };

  it('keeps the first record unless the new one replaces it, for the same player only', () =>
    withRollback(async (db) => {
      const [bob, eve] = await db
        .insert(players)
        .values([
          { handle: 'rollback-bob', chesscomUsername: 'rollback-bob', displayName: 'rollback-bob' },
          { handle: 'rollback-eve', chesscomUsername: 'rollback-eve', displayName: 'rollback-eve' },
        ])
        .returning({ id: players.id });
      const repo = trainingRepo(db);
      const row = async () =>
        (await db.select().from(botGames).where(eq(botGames.sessionId, sessionId)))[0];

      await repo.recordBotGame(bob!.id, { ...timeout, revenge: true });
      await repo.recordBotGame(bob!.id, offline);
      expect(await row()).toMatchObject({ result: 'loss', reason: 'timeout' });

      await repo.recordBotGame(eve!.id, offline, { replace: true });
      expect(await row()).toMatchObject({ playerId: bob!.id, result: 'loss' });

      await repo.recordBotGame(bob!.id, offline, { replace: true });
      expect(await row()).toMatchObject({
        playerId: bob!.id,
        result: 'win',
        reason: 'checkmate',
        plies: 41,
        endedAt: offline.endedAt,
        revenge: true,
      });

      await repo.recordBotGame(
        bob!.id,
        { ...offline, result: 'loss', reason: 'resign' },
        { replace: true },
      );
      expect(await row()).toMatchObject({ result: 'win', reason: 'checkmate' });
    }));
});

describe.skipIf(!testDatabaseUrl)('trainingRepo plans', () => {
  it('keeps the first plan saved unless it is replaced', () =>
    withRollback(async (db) => {
      const [bob] = await db
        .insert(players)
        .values({ handle: 'rollback-bob', chesscomUsername: 'rollback-bob', displayName: 'Bob' })
        .returning({ id: players.id });
      const repo = trainingRepo(db);
      const first = [{ kind: 'puzzles', target: 5 }];
      const second = [{ kind: 'build-repertoire' }];
      expect(await repo.savePlan(bob!.id, '2026-12-03', first)).toEqual(first);
      expect(await repo.savePlan(bob!.id, '2026-12-03', second)).toEqual(first);
      await repo.replacePlan(bob!.id, '2026-12-03', second);
      expect(await repo.plan(bob!.id, '2026-12-03')).toEqual(second);
      await repo.replacePlan(bob!.id, '2026-12-04', first);
      expect(await repo.plan(bob!.id, '2026-12-04')).toEqual(first);
    }));
});

describe.skipIf(!testDatabaseUrl)('coach support', () => {
  const game = (n: number, warnings: number) => ({
    sessionId: `6d1f4b8e-2a3c-4e5f-8a9b-0c1d2e3f4a${String(n).padStart(2, '0')}`,
    result: 'loss' as const,
    reason: 'checkmate',
    plies: 30,
    revenge: false,
    opportunity: false,
    imitate: false,
    warnings,
    endedAt: new Date(Date.UTC(2026, 11, 1, 9, n)),
  });

  it('starts new players at full support and lists warnings since the last change', () =>
    withRollback(async (db) => {
      const repo = trainingRepo(db);
      const people = playerRepo(db);
      const ann = (await people.createSparring('Ann', 'rollback-ann'))!;
      expect(ann).toMatchObject({ coachSupport: 3, coachSupportAt: null });
      for (const [n, warnings] of [
        [1, 4],
        [2, 0],
        [3, 1],
      ] as const)
        await repo.recordBotGame(ann.id, game(n, warnings));
      expect(await repo.recentWarnings(ann.id, null, 3)).toEqual([1, 0, 4]);
      expect(await repo.recentWarnings(ann.id, new Date(Date.UTC(2026, 11, 1, 9, 1)), 3)).toEqual([
        1, 0,
      ]);

      const offline = { ...game(4, 0), warnings: undefined };
      await repo.recordBotGame(ann.id, offline, { replace: true });
      await repo.recordBotGame(ann.id, { ...game(5, 2), reason: 'timeout' });
      const cutShort = { ...offline, sessionId: game(5, 0).sessionId };
      await repo.recordBotGame(ann.id, cutShort, { replace: true });
      expect(await repo.recentWarnings(ann.id, null, 3)).toEqual([2, 1, 0]);

      await people.setCoachSupport(ann.id, 2);
      expect(await people.findById(ann.id)).toMatchObject({ coachSupport: 2 });
      const { coachSupportAt } = (await people.findById(ann.id))!;
      expect(await repo.recentWarnings(ann.id, coachSupportAt, 3)).toEqual([]);
    }));
});

describe.skipIf(!testDatabaseUrl)('trainingRepo.activity', () => {
  it('counts each lesson and vision game once on the day of its last run', () =>
    withRollback(async (db) => {
      const [ana] = await db
        .insert(players)
        .values({ handle: 'rollback-ana', displayName: 'rollback-ana', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = ana!.id;
      const day = (d: number, h = 10) => new Date(Date.UTC(2026, 11, d, h));
      await db.insert(lessonProgress).values([
        { playerId, lessonId: 'check', best: 3, attempts: 2, updatedAt: day(2) },
        {
          playerId,
          lessonId: 'mate',
          best: 1,
          attempts: 1,
          updatedAt: day(2, 23),
          createdAt: day(1),
        },
        { playerId, lessonId: 'pawn', best: 1, attempts: 1, updatedAt: day(3) },
      ]);
      await db.insert(visionScores).values([
        {
          playerId,
          game: 'find-square',
          best: 5,
          last: 5,
          plays: 4,
          updatedAt: day(2),
          createdAt: new Date(Date.UTC(2026, 10, 30, 10)),
        },
      ]);
      const repo = trainingRepo(db);
      const days = await repo.activity(playerId, {
        from: day(1, 0),
        to: day(4, 0),
        timeZone: 'Europe/Paris',
        minPlies: 20,
      });
      expect(days.get('2026-12-02')).toMatchObject({ lessons: 1, vision: 1 });
      expect(days.get('2026-12-03')).toMatchObject({ lessons: 2, vision: 0 });
      expect(await repo.firstActivity(playerId)).toEqual(new Date(Date.UTC(2026, 10, 30, 10)));
    }));
});
