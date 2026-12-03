import { endgameScanJob, QUEUES } from '@sparring/shared';
import { Queue, Worker } from 'bullmq';
import type { FastifyBaseLogger } from 'fastify';
import { scanEndgames, type EndgameScanDeps, type EndgameScanResult } from './scan.js';

export class EndgameScanIncomplete extends Error {
  constructor(readonly result: EndgameScanResult) {
    super(`${result.failed} games could not be scanned`);
  }
}

/** A failed probe fails the job after the other games are saved, so BullMQ retries it later. */
export async function runEndgameScan(deps: EndgameScanDeps, playerId: string) {
  const result = await scanEndgames(deps, playerId);
  if (result.failed > 0) throw new EndgameScanIncomplete(result);
  return result;
}

/**
 * A scan queued while a job for the player is still running is refused by the job id, so once
 * the job is gone the games still waiting are queued again.
 */
export async function requeueIfPending(
  store: EndgameScanDeps['store'],
  playerId: string,
  enqueue: (playerId: string) => Promise<void>,
) {
  if ((await store.pendingGames(playerId, 1)).length > 0) await enqueue(playerId);
}

export interface EndgameScansOptions extends EndgameScanDeps {
  redisUrl: string;
  log: FastifyBaseLogger;
}

export function scanEvents(
  store: EndgameScanDeps['store'],
  enqueue: (playerId: string) => Promise<void>,
  log: FastifyBaseLogger,
) {
  return {
    completed: (playerId: string, result: EndgameScanResult) => {
      if (result.found > 0) log.info({ playerId, ...result }, 'endgames scanned');
      requeueIfPending(store, playerId, enqueue).catch((err: unknown) =>
        log.error({ err, playerId }, 'could not queue the endgame scan'),
      );
    },
    failed: (playerId: string | undefined, err: Error) =>
      log.warn({ err, playerId }, 'the endgame scan failed'),
  };
}

/**
 * The scan runs inside the API rather than the worker so that the API's one Lichess tablebase
 * queue, with its back-off, serves every request; the worker only queues scans.
 */
export function startEndgameScans({ redisUrl, log, ...deps }: EndgameScansOptions) {
  const connection = { url: redisUrl };
  const queue = new Queue(QUEUES.endgames, { connection });
  const enqueue = async (playerId: string) => {
    await queue.add('scan-endgames', { playerId }, endgameScanJob(playerId));
  };

  const worker = new Worker<{ playerId: string }, EndgameScanResult>(
    QUEUES.endgames,
    (job) => runEndgameScan(deps, job.data.playerId),
    { connection, concurrency: 1, maxStalledCount: 10 },
  );
  const events = scanEvents(deps.store, enqueue, log);
  worker.on('completed', (job, result) => events.completed(job.data.playerId, result));
  worker.on('failed', (job, err) => events.failed(job?.data.playerId, err));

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
