import { isLastTry, jobs, QUEUES, work, type PgBoss } from '@sparring/queue';
import type { FastifyBaseLogger } from 'fastify';
import { scanEndgames, type EndgameScanDeps, type EndgameScanResult } from './scan.js';

export class EndgameScanIncomplete extends Error {
  constructor(readonly result: EndgameScanResult) {
    super(`${result.failed} games could not be scanned`);
  }
}

/** A failed probe fails the job after the other games are saved, so the queue retries it later. */
export async function runEndgameScan(deps: EndgameScanDeps, playerId: string, lastTry = false) {
  const result = await scanEndgames(deps, playerId, { lastTry });
  if (result.failed > 0) throw new EndgameScanIncomplete(result);
  return result;
}

/** A job scans one batch of games: the ones still waiting are queued again. */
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
export const RESCAN_AFTER_FAILURE_SECONDS = 30 * 60;

export interface EndgameScansOptions extends EndgameScanDeps {
  boss: PgBoss;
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
    completed: async (playerId: string, result: EndgameScanResult) => {
      if (result.found > 0) log.info({ playerId, ...result }, 'endgames scanned');
      await requeue(playerId);
    },
    failed: async (playerId: string, err: unknown, lastTry: boolean) => {
      log.warn({ err, playerId }, 'the endgame scan failed');
      if (lastTry) await requeue(playerId, RESCAN_AFTER_FAILURE_SECONDS);
    },
  };
}

/**
 * The scan runs inside the API rather than the worker so that the API's one Lichess tablebase
 * queue, with its back-off, serves every request; the worker only queues scans.
 */
export async function startEndgameScans({ boss, log, ...deps }: EndgameScansOptions) {
  const enqueue: Enqueue = async (playerId, delay) => {
    await jobs(boss).endgameScan(playerId, delay);
  };
  const events = scanEvents(deps.store, enqueue, log);
  await work(boss, QUEUES.endgames, 1, async (job) => {
    const { playerId } = job.data;
    const lastTry = isLastTry(QUEUES.endgames, job);
    try {
      const result = await runEndgameScan(deps, playerId, lastTry);
      await events.completed(playerId, result);
      return result;
    } catch (err) {
      await events.failed(playerId, err, lastTry);
      throw err;
    }
  });

  return {
    enqueue,
    /** Games analysed before the scan existed, or while the API was down. */
    backfill: async () => {
      const players = await deps.store.playersToScan();
      await Promise.all(players.map((playerId) => enqueue(playerId)));
      return players.length;
    },
  };
}
