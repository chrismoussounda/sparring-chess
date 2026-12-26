import { describe, expect, it } from 'vitest';
import { camps } from '../schema/camp.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { campRepo, savedCampRepo } from './camp.js';
import { reviewRepo } from './review.js';

const FEN = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const now = new Date('2026-12-23T12:00:00Z');
const tomorrow = new Date('2026-12-24T12:00:00Z');
const content = { lessonPositions: [], endgameLessons: [], openings: [] };

describe.skipIf(!testDatabaseUrl)('campRepo', () => {
  it('saves a position once, reviews it when due and stores the grade', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t1', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = campRepo(db);
      const input = {
        color: 'white' as const,
        moves: ['e2e4', 'c7c5'],
        fen: FEN,
        opening: null,
        elo: 1200,
      };
      const id = await repo.save(playerId, input, now, true);
      expect(await repo.save(playerId, input, tomorrow, true)).toBe(id);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(now);

      const review = reviewRepo(db);
      expect(await review.due(playerId, now, 20, content)).toEqual([
        { source: 'camp', id, fen: FEN, dueAt: now },
      ]);

      expect(
        await repo.graded(playerId, id, { due: tomorrow.toISOString() }, tomorrow, true, now),
      ).toBe(true);
      expect(await repo.graded(playerId, id, {}, tomorrow, false, now)).toBe(false);
      expect(await review.count(playerId, now, content)).toBe(0);
      expect(await repo.get(playerId, id)).toMatchObject({
        moves: ['e2e4', 'c7c5'],
        timesSeen: 1,
        nextDueAt: tomorrow,
      });
      expect(await repo.get('00000000-0000-0000-0000-000000000000', id)).toBeNull();

      const later = new Date('2027-01-20T12:00:00Z');
      await repo.graded(playerId, id, {}, later, true, tomorrow);
      expect(await repo.save(playerId, input, tomorrow, false)).toBe(id);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(later);
      await repo.save(playerId, input, tomorrow, true);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(tomorrow);
    }));
});

describe.skipIf(!testDatabaseUrl)('savedCampRepo', () => {
  it('keeps one camp per plan, lists the last played first and drops a plan with its copies', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t2', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = savedCampRepo(db);
      const italian = {
        plan: 'white|italian|1200|human',
        color: 'white' as const,
        opening: 'italian',
        elo: 1200,
        personality: 'human' as const,
        moves: ['e2e4', 'e7e5'],
        judged: [{ verdict: 'logical', principles: ['centre-pawn'] }],
      };
      const free = {
        ...italian,
        plan: 'black||1600|limited',
        color: 'black' as const,
        opening: null,
      };
      const id = await repo.save(playerId, italian, now);
      await repo.save(playerId, free, now);
      const longer = { ...italian, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] };
      expect(await repo.save(playerId, longer, tomorrow)).toBe(id);

      const list = await repo.list(playerId);
      expect(list.map((c) => c.plan)).toEqual([italian.plan, free.plan]);
      expect(list[0]).toMatchObject({ id, moves: longer.moves, updatedAt: tomorrow });

      // A copy another device made offline, as a sync push would bring it.
      await db.insert(camps).values({ playerId, ...italian, createdAt: now, updatedAt: now });
      expect(await repo.list(playerId)).toHaveLength(2);
      expect(await repo.remove('00000000-0000-0000-0000-000000000000', id)).toBe(false);
      expect(await repo.remove(playerId, id)).toBe(true);
      expect((await repo.list(playerId)).map((c) => c.plan)).toEqual([free.plan]);
    }));
});
