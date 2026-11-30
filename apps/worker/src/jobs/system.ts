import type { Job } from 'bullmq';
import type { Logger } from 'pino';

export async function processSystemJob(job: Job, log: Logger) {
  switch (job.name) {
    case 'ping':
      log.debug({ jobId: job.id }, 'ping');
      return { pong: true, at: new Date().toISOString() };
    default:
      throw new Error(`Unknown system job: ${job.name}`);
  }
}
