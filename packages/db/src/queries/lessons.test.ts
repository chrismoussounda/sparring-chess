import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { lessonRepo, type LessonPositionReview } from './lessons.js';

const review = (idx: number, status: LessonPositionReview['status']): LessonPositionReview => ({
  idx,
  status,
  timesFixed: status === 'improving' ? 1 : 0,
  card: { lastReview: '2026-12-06T00:00:00.000Z' },
  nextDueAt: new Date('2026-12-07T00:00:00Z'),
});

describe.skipIf(!testDatabaseUrl)('lessonRepo', () => {
  it('keeps the best score, the first pass and every position seen', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'lesson.t1', displayName: 'Lesson', origin: 'sparring' })
        .returning({ id: players.id });
      const id = player!.id;
      const repo = lessonRepo(db);
      expect(await repo.progress(id)).toEqual([]);

      const first = await repo.record(id, 'pins-drills', {
        right: 3,
        passed: false,
        positions: [review(0, 'improving'), review(1, 'new')],
      });
      expect(first).toMatchObject({ best: 3, attempts: 1, passedAt: null });

      const second = await repo.record(id, 'pins-drills', {
        right: 5,
        passed: true,
        positions: [review(0, 'improving')],
      });
      expect(second).toMatchObject({ best: 5, attempts: 2 });
      expect(second.passedAt).toBeInstanceOf(Date);

      const third = await repo.record(id, 'pins-drills', {
        right: 1,
        passed: false,
        positions: [],
      });
      expect(third).toMatchObject({ best: 5, attempts: 3, passedAt: second.passedAt });

      const positions = await repo.positions(id, 'pins-drills');
      expect(positions.map((p) => [p.idx, p.timesSeen, p.status])).toEqual([
        [0, 2, 'improving'],
        [1, 1, 'new'],
      ]);
      expect(await repo.positions(id, 'pin')).toEqual([]);
    }));

  it('lets only the released sync of a player be claimed again', () =>
    withRollback(async (db) => {
      const rows = await db
        .insert(players)
        .values([
          { handle: 'lesson.t2', displayName: 'Ann', origin: 'sparring' },
          { handle: 'lesson.t3', displayName: 'Bob', origin: 'sparring' },
        ])
        .returning({ id: players.id });
      const [ann, bob] = rows.map((r) => r.id) as [string, string];
      const repo = lessonRepo(db);
      const [one, two] = [randomUUID(), randomUUID()];
      expect(await repo.claimSync(ann, one)).toBe(true);
      expect(await repo.claimSync(ann, two)).toBe(true);
      expect(await repo.claimSync(bob, one)).toBe(true);
      expect(await repo.claimSync(ann, one)).toBe(false);

      await repo.releaseSync(ann, one);
      expect(await repo.claimSync(bob, one)).toBe(false);
      expect(await repo.claimSync(ann, two)).toBe(false);
      expect(await repo.claimSync(ann, one)).toBe(true);
    }));
});
