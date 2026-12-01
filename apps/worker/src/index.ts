import { createDb, syncStore } from '@sparring/db';
import { QUEUES } from '@sparring/shared';
import { Queue, Worker } from 'bullmq';
import { pino } from 'pino';
import { loadConfig } from './config.js';
import { syncPlayer } from './jobs/sync.js';
import { processSystemJob } from './jobs/system.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
// BullMQ workers require maxRetriesPerRequest: null.
const connection = { url: config.REDIS_URL, maxRetriesPerRequest: null };
const { db, close: closeDb } = createDb(config.DATABASE_URL, { max: 5 });
const store = syncStore(db);

const syncQueue = new Queue(QUEUES.sync, { connection });
const analysisQueue = new Queue(QUEUES.analysis, { connection });
const once = { removeOnComplete: true, removeOnFail: true };

async function enqueueSync(playerId: string) {
  await syncQueue.add('sync-player', { playerId }, { jobId: `sync-${playerId}`, ...once });
}

async function enqueueAnalysis(playerId: string) {
  await analysisQueue.add(
    'analyse-player',
    { playerId },
    { jobId: `analyse-${playerId}`, ...once },
  );
}

const workers = [
  new Worker(QUEUES.system, (job) => processSystemJob(job, log), { connection }),
  new Worker(
    QUEUES.sync,
    async (job) => {
      if (job.name === 'sync-active') {
        const ids = await store.activePlayers(config.SYNC_ACTIVE_DAYS);
        await Promise.all(ids.map(enqueueSync));
        return { queued: ids.length };
      }
      return syncPlayer(
        { store, fetch, log, maxGames: config.IMPORT_MAX_GAMES, enqueueAnalysis },
        job.data.playerId,
      );
    },
    // chess.com and Lichess both ask for one request at a time from a client.
    { connection, concurrency: 1 },
  ),
];

await syncQueue.upsertJobScheduler(
  'daily-sync',
  { pattern: '0 3 * * *', tz: 'UTC' },
  { name: 'sync-active' },
);

for (const worker of workers) {
  worker.on('failed', (job, err) =>
    log.error({ queue: worker.name, jobId: job?.id, err }, 'job failed'),
  );
}
log.info({ queues: workers.map((w) => w.name) }, 'worker started');

async function shutdown(signal: string) {
  log.info({ signal }, 'shutting down');
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all([syncQueue.close(), analysisQueue.close()]);
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
