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
export async function runEndgameScan(deps: EndgameScanDeps, playerId: string, lastTry = false) {
  const result = await scanEndgames(deps, playerId, { lastTry });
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
  enqueue: Enqueue,
  delay?: number,
) {
  if ((await store.pendingGames(playerId, 1)).length > 0) await enqueue(playerId, delay);
}

type Enqueue = (playerId: string, delay?: number) => Promise<void>;

// After a job gives up, its games wait a while: Lichess may be down for longer than the retries.
export const RESCAN_AFTER_FAILURE_MS = 30 * 60_000;

export interface EndgameScansOptions extends EndgameScanDeps {
  redisUrl: string;
  log: FastifyBaseLogger;
}

export function scanEvents(
  store: EndgameScanDeps['store'],
  enqueue: Enqueue,
  log: FastifyBaseLogger,
) {
  const requeue = (playerId: string, delay?: number) =>
    requeueIfPending(store, playerId, enqueue, delay).catch((err: unknown) =>
      log.error({ err, playerId }, 'could not queue the endgame scan'),
    );
  return {
    completed: (playerId: string, result: EndgameScanResult) => {
      if (result.found > 0) log.info({ playerId, ...result }, 'endgames scanned');
      return requeue(playerId);
    },
    failed: async (playerId: string | undefined, err: Error, lastTry: boolean) => {
      log.warn({ err, playerId }, 'the endgame scan failed');
      if (playerId && lastTry) await requeue(playerId, RESCAN_AFTER_FAILURE_MS);
    },
  };
}

/**
 * The scan runs inside the API rather than the worker so that the API's one Lichess tablebase
 * queue, with its back-off, serves every request; the worker only queues scans.
 */
export function startEndgameScans({ redisUrl, log, ...deps }: EndgameScansOptions) {
  const connection = { url: redisUrl };
  const queue = new Queue(QUEUES.endgames, { connection });
  const enqueue: Enqueue = async (playerId, delay) => {
    await queue.add('scan-endgames', { playerId }, { ...endgameScanJob(playerId), delay });
  };
  const attempts = endgameScanJob('').attempts;

  const worker = new Worker<{ playerId: string }, EndgameScanResult>(
    QUEUES.endgames,
    (job) => runEndgameScan(deps, job.data.playerId, job.attemptsMade + 1 >= attempts),
    { connection, concurrency: 1, maxStalledCount: 10 },
  );
  const events = scanEvents(deps.store, enqueue, log);
  worker.on('completed', (job, result) => void events.completed(job.data.playerId, result));
  worker.on(
    'failed',
    (job, err) => void events.failed(job?.data.playerId, err, (job?.attemptsMade ?? 0) >= attempts),
  );

  return {
    enqueue,
    /** Games analysed before the scan existed, or while the API was down. */
    backfill: async () => {
      const players = await deps.store.playersToScan();
      await Promise.all(players.map((playerId) => enqueue(playerId)));
      return players.length;
    },
    close: async () => {
      await worker.close();
      await queue.close();
    },
  };
}
