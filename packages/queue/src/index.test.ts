import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isLastTry, jobs, type PgBoss, QUEUES, schedule, SCHEDULES, startQueues } from './index.js';

const url = process.env.DATABASE_URL;

describe('isLastTry', () => {
  it('is the run after the last retry the queue allows', () => {
    expect(isLastTry(QUEUES.endgames, { retryCount: 3 })).toBe(false);
    expect(isLastTry(QUEUES.endgames, { retryCount: 4 })).toBe(true);
  });
});

describe.skipIf(!url)('queues on postgres', () => {
  const schema = `pgboss_test_${process.pid}`;
  let boss: PgBoss;
  const fail = (err: Error) => {
    throw err;
  };

  beforeAll(async () => {
    boss = await startQueues(url!, fail, { max: 2, schema });
  });
  afterAll(async () => {
    await boss.getDb().executeSql(`drop schema if exists ${schema} cascade`);
    await boss.stop({ graceful: false });
  });

  it('starts again over queues that exist', async () => {
    const again = await startQueues(url!, fail, { max: 1, schema });
    expect(
      (await again.getQueues())
        .map((queue) => queue.name)
        .filter((name) => !name.startsWith('__'))
        .sort(),
    ).toEqual(Object.values(QUEUES).sort());
    await again.stop({ graceful: false });
  });

  it('keeps one job waiting and one running per player', async () => {
    const queue = jobs(boss);
    expect(await queue.sync('p1')).toBeTruthy();
    expect(await queue.sync('p1')).toBeNull();
    expect(await queue.sync('p2')).toBeTruthy();

    const [running] = await boss.fetch<{ playerId: string }>(QUEUES.sync);
    expect(running).toBeTruthy();
    const playerId = running!.data.playerId;
    expect(await queue.sync(playerId)).toBeTruthy();
    expect(await queue.sync(playerId)).toBeNull();
  });

  it('upgrades a waiting sync to fetch older games, never downgrades it', async () => {
    const queue = jobs(boss);
    await queue.sync('p9');
    await queue.sync('p9', true);
    await queue.sync('p9');
    const waiting = await boss.findJobs<{ playerId: string }>(QUEUES.sync, { queued: true });
    expect(waiting.map((job) => job.data).filter((data) => data.playerId === 'p9')).toEqual([
      { kind: 'sync-player', playerId: 'p9', older: true },
    ]);
  });

  it('upgrades a waiting repertoire rebuild to drop the starters, never downgrades it', async () => {
    const queue = jobs(boss);
    await queue.repertoire('p1');
    await queue.repertoire('p1', true);
    await queue.repertoire('p1');
    const waiting = await boss.findJobs(QUEUES.profile, { queued: true });
    expect(waiting.map((job) => job.data)).toEqual([
      { kind: 'rebuild-repertoire', playerId: 'p1', dropStarters: true },
    ]);
  });

  it('delays the skills rebuild so a burst of attempts shares it', async () => {
    const id = await jobs(boss).skills('p1');
    const job = await boss.getJobById(QUEUES.skills, id!);
    expect(job!.startAfter.getTime()).toBeGreaterThan(Date.now() + 1000);
  });

  it('schedules the daily sync, the monthly puzzles and the hourly cleanup in UTC', async () => {
    await schedule(boss);
    await schedule(boss);
    const schedules = await boss.getSchedules();
    expect(schedules.map((s) => [s.name, s.key, s.cron, s.timezone]).sort()).toEqual(
      SCHEDULES.map((s) => [s.queue, s.key, s.cron, 'UTC']).sort(),
    );
  });
});
