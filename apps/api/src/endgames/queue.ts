import { QUEUES } from '@sparring/shared';
import { Queue, Worker } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import { scanEndgames, type EndgameScanDeps, type EndgameScanResult } from './scan.js';

export interface EndgameScansOptions extends EndgameScanDeps {
  redisUrl: string;
  log: () => FastifyBaseLogger;
}

/**
 * The scan runs inside the API rather than the worker so that the API's one Lichess tablebase
 * queue, with its back-off, serves every request; the worker only queues scans.
 */
export function startEndgameScans({ redisUrl, log, ...deps }: EndgameScansOptions) {
  const connection = { url: redisUrl };
  const queue = new Queue(QUEUES.endgames, { connection });
  const enqueue = async (playerId: string) => {
    await queue.add(
      'scan-endgames',
      { playerId },
      { jobId: `endgames-${playerId}`, removeOnComplete: true, removeOnFail: true },
    );
  };

  const worker = new Worker<{ playerId: string }, EndgameScanResult>(
    QUEUES.endgames,
    (job) => scanEndgames(deps, job.data.playerId),
    { connection, concurrency: 1, maxStalledCount: 10 },
  );
  worker.on('completed', (job, result) => {
    if (result.found > 0) {
      log().info({ playerId: job.data.playerId, ...result }, 'endgames scanned');
    }
    // A game analysed while this job ran was refused by the job id.
    if (result.more) {
      enqueue(job.data.playerId).catch((err: unknown) =>
        log().error({ err, playerId: job.data.playerId }, 'could not queue the endgame scan'),
      );
    }
  });
  worker.on('failed', (job, err) =>
    log().warn({ err, playerId: job?.data.playerId }, 'the endgame scan failed'),
  );

  return {
    enqueue,
    /** Games analysed before the scan existed, or while the API was down. */
    backfill: async () => {
      const players = await deps.store.playersToScan();
      await Promise.all(players.map(enqueue));
      return players.length;
    },
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
