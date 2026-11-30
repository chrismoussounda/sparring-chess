import { QUEUES } from '@sparring/shared';
import { Worker } from 'bullmq';
import { pino } from 'pino';
import { loadConfig } from './config.js';
import { processSystemJob } from './jobs/system.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
// BullMQ workers require maxRetriesPerRequest: null.
const connection = { url: config.REDIS_URL, maxRetriesPerRequest: null };

const workers = [new Worker(QUEUES.system, (job) => processSystemJob(job, log), { connection })];

for (const worker of workers) {
  worker.on('failed', (job, err) =>
    log.error({ queue: worker.name, jobId: job?.id, err }, 'job failed'),
  );
}
log.info({ queues: workers.map((w) => w.name) }, 'worker started');

async function shutdown(signal: string) {
  log.info({ signal }, 'shutting down');
  await Promise.all(workers.map((w) => w.close()));
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
