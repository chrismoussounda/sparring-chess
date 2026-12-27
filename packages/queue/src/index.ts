import { PgBoss, type Job, type Queue } from 'pg-boss';

export { PgBoss, type Job };

export const QUEUES = {
  system: 'system',
  sync: 'sync',
  analysis: 'analysis',
  profile: 'profile',
  puzzles: 'puzzles',
  scout: 'scout',
  endgames: 'endgames',
  skills: 'skills',
} as const;
export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface JobData {
  system: { kind: 'index-positions' } | { kind: 'cleanup' };
  sync: { kind: 'sync-player'; playerId: string; older?: boolean } | { kind: 'sync-active' };
  analysis: { playerId: string };
  profile:
    | { kind: 'build-profile'; playerId: string }
    | { kind: 'rebuild-repertoire'; playerId: string; dropStarters?: boolean };
  puzzles: { kind: 'import-puzzles' };
  scout: { kind: 'scout-fetch' | 'scout-analyse'; scoutId: string };
  endgames: { playerId: string };
  skills: { playerId: string };
}

const HOUR = 3600;

// Stately: per key, one job waiting and one running. A request made while the key's job runs
// waits behind it instead of being refused. The heartbeat hands the job of a worker that died
// (a deploy, a crash) to the next one within a minute.
const BASE = {
  policy: 'stately',
  heartbeatSeconds: 30,
  expireInSeconds: 4 * HOUR,
  retryLimit: 2,
  retryDelay: 30,
  deleteAfterSeconds: HOUR,
} satisfies Omit<Queue, 'name'>;

export const QUEUE_OPTIONS: Record<QueueName, Omit<Queue, 'name'>> = {
  system: BASE,
  sync: BASE,
  // A run only claims the player's next pending game, so retrying it is always safe.
  analysis: { ...BASE, retryLimit: 5, retryBackoff: true },
  profile: BASE,
  // The import holds a 300 MB download open for minutes: never retried at once. A deploy that
  // stops it uses up a try too.
  puzzles: { ...BASE, retryLimit: 3, retryDelay: HOUR },
  scout: { ...BASE, retryLimit: 5 },
  endgames: { ...BASE, retryLimit: 4, retryDelay: 60, retryBackoff: true },
  skills: BASE,
};

export const isLastTry = (queue: QueueName, job: Pick<Job, 'retryCount'>) =>
  job.retryCount >= (QUEUE_OPTIONS[queue].retryLimit ?? 0);

export async function startQueues(
  connectionString: string,
  onError: (err: Error) => void,
  options: { max?: number; schema?: string } = {},
) {
  const boss = new PgBoss({ connectionString, schema: 'pgboss', ...options });
  boss.on('error', onError);
  await boss.start();
  for (const [name, { policy, ...settings }] of Object.entries(QUEUE_OPTIONS)) {
    if (await boss.getQueue(name)) await boss.updateQueue(name, settings);
    else await boss.createQueue(name, { policy, ...settings });
  }
  return boss;
}

type Sender = Pick<PgBoss, 'send' | 'upsert'>;

function send<Q extends QueueName>(
  boss: Sender,
  queue: Q,
  data: JobData[Q],
  singletonKey: string,
  startAfter = 0,
) {
  return boss.send(queue, data, { singletonKey, ...(startAfter > 0 && { startAfter }) });
}

/** Every job the API and the worker queue, one key per player or scout. Delays are in seconds. */
export function jobs(boss: Sender) {
  return {
    // A waiting sync is never downgraded from fetching older games, only upgraded to it.
    sync: async (playerId: string, older = false) => {
      const singletonKey = `sync-${playerId}`;
      if (!older) return send(boss, QUEUES.sync, { kind: 'sync-player', playerId }, singletonKey);
      const data: JobData['sync'] = { kind: 'sync-player', playerId, older };
      await boss.upsert(QUEUES.sync, data, { singletonKey });
      return null;
    },
    analysis: (playerId: string) =>
      send(boss, QUEUES.analysis, { playerId }, `analyse-${playerId}`),
    indexing: () => send(boss, QUEUES.system, { kind: 'index-positions' }, 'index-positions'),
    cleanup: () => send(boss, QUEUES.system, { kind: 'cleanup' }, 'cleanup'),
    profile: (playerId: string) =>
      send(boss, QUEUES.profile, { kind: 'build-profile', playerId }, `profile-${playerId}`, 5),
    // A waiting rebuild is never downgraded from dropping the starters, only upgraded to it.
    repertoire: async (playerId: string, dropStarters = false) => {
      const singletonKey = `repertoire-${playerId}`;
      if (!dropStarters) {
        return send(
          boss,
          QUEUES.profile,
          { kind: 'rebuild-repertoire', playerId },
          singletonKey,
          5,
        );
      }
      const data: JobData['profile'] = { kind: 'rebuild-repertoire', playerId, dropStarters };
      await boss.upsert(QUEUES.profile, data, { singletonKey, startAfter: 5 });
      return null;
    },
    endgameScan: (playerId: string, delay = 0) =>
      send(boss, QUEUES.endgames, { playerId }, `endgames-${playerId}`, delay),
    // The delay lets a burst of lesson and puzzle attempts share one rebuild.
    skills: (playerId: string) => send(boss, QUEUES.skills, { playerId }, `skills-${playerId}`, 3),
    scout: (scoutId: string, step: 'fetch' | 'analyse', delay = 0) =>
      send(
        boss,
        QUEUES.scout,
        { kind: `scout-${step}`, scoutId },
        `scout-${step}-${scoutId}`,
        delay,
      ),
    puzzles: () => send(boss, QUEUES.puzzles, { kind: 'import-puzzles' }, 'import-puzzles'),
  };
}
export type Jobs = ReturnType<typeof jobs>;

export function work<Q extends QueueName>(
  boss: Pick<PgBoss, 'work'>,
  queue: Q,
  concurrency: number,
  handler: (job: Job<JobData[Q]>) => Promise<unknown>,
) {
  return boss.work<JobData[Q]>(queue, { localConcurrency: concurrency, batchSize: 1 }, ([job]) =>
    handler(job!),
  );
}

export const SCHEDULES = [
  { queue: QUEUES.sync, key: 'daily-sync', cron: '0 3 * * *', data: { kind: 'sync-active' } },
  // Lichess publishes the puzzle database on the 1st of each month.
  {
    queue: QUEUES.puzzles,
    key: 'monthly-puzzles',
    cron: '0 5 2 * *',
    data: { kind: 'import-puzzles' },
  },
  { queue: QUEUES.system, key: 'hourly-cleanup', cron: '17 * * * *', data: { kind: 'cleanup' } },
] as const;

export async function schedule(boss: Pick<PgBoss, 'schedule'>) {
  for (const { queue, key, cron, data } of SCHEDULES) {
    await boss.schedule(queue, cron, data, { tz: 'UTC', key, singletonKey: data.kind });
  }
}
