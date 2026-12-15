import {
  analysisStore,
  createDb,
  lichessPuzzleStore,
  mistakeStore,
  positionIndex,
  repertoireRepo,
  scoutStore,
  skillRepo,
  syncStore,
} from '@sparring/db';
import type { HumanModel } from '@sparring/coach';
import { EnginePool, Maia3Client, syzygyOptions } from '@sparring/engine';
import {
  analysisJob,
  endgameScanJob,
  QUEUES,
  SCOUT_ENGINE,
  skillsAgainKey,
  syncAgainKey,
  skillsJob,
} from '@sparring/shared';
import { type Job, Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { pino } from 'pino';
import { loadConfig } from './config.js';
import { analyseNextGame, cachedLines, MULTI_PV } from './jobs/analyse.js';
import { importLichessPuzzles } from './jobs/lichessPuzzles.js';
import { extractMistakes } from './jobs/mistakes.js';
import { withPuzzles } from './jobs/puzzles.js';
import { indexPositions } from './jobs/positions.js';
import { profileDue, rebuildProfile } from './jobs/profile.js';
import { rebuildRepertoire } from './jobs/repertoire.js';
import { rebuildSkills } from './jobs/skills.js';
import { analyseScoutGame, fetchScout, type ScoutStep } from './jobs/scout.js';
import { syncPlayer } from './jobs/sync.js';
import { processSystemJob } from './jobs/system.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
// BullMQ workers require maxRetriesPerRequest: null.
const connection = { url: config.REDIS_URL, maxRetriesPerRequest: null };
const redis = new Redis(config.REDIS_URL, { maxRetriesPerRequest: 1 });
const { db, close: closeDb } = createDb(config.DATABASE_URL, { max: 5 });
const store = syncStore(db);
const analyses = analysisStore(db);
const mistakes = mistakeStore(db);
const positions = positionIndex(db);
const repertoire = repertoireRepo(db);
const lichessPuzzles = lichessPuzzleStore(db);
const scouts = scoutStore(db);
const skills = skillRepo(db);
const pool = await EnginePool.create({
  path: config.STOCKFISH_PATH,
  size: config.ENGINE_POOL_BATCH,
  options: { Threads: 1, Hash: 64, ...syzygyOptions(config.SYZYGY_PATH) },
});
const provider = cachedLines(
  {
    lines: async (fen) => {
      const result = await pool.analyse(fen, {
        limit: { depth: config.ANALYSIS_DEPTH },
        multiPv: MULTI_PV,
      });
      return result.lines.map((line) => ({ moves: line.pv, score: line.score }));
    },
  },
  analyses,
  config.ANALYSIS_DEPTH,
);

const scoutDepth = SCOUT_ENGINE.standard.depth!;
const standardProvider = cachedLines(
  {
    lines: async (fen) => {
      const result = await pool.analyse(fen, { limit: { depth: scoutDepth }, multiPv: MULTI_PV });
      return result.lines.map((line) => ({ moves: line.pv, score: line.score }));
    },
  },
  analyses,
  scoutDepth,
);

const maia = config.MAIA3_URL
  ? new Maia3Client({ url: config.MAIA3_URL, timeoutMs: 30_000 })
  : null;
const human: HumanModel | undefined = maia
  ? (positions) =>
      maia.policy(positions).then(
        (policies) => policies.map((p) => p.moves),
        (err: unknown) => {
          log.warn({ err }, 'Maia-3 failed, analysing without human probabilities');
          throw err;
        },
      )
  : undefined;
if (!maia) log.warn('No MAIA3_URL: analysis runs without human probabilities');

const syncQueue = new Queue(QUEUES.sync, { connection });
const analysisQueue = new Queue(QUEUES.analysis, { connection });
const profileQueue = new Queue(QUEUES.profile, { connection });
const systemQueue = new Queue(QUEUES.system, { connection });
const puzzleQueue = new Queue(QUEUES.puzzles, { connection });
const scoutQueue = new Queue(QUEUES.scout, { connection });
const endgamesQueue = new Queue(QUEUES.endgames, { connection });
const skillsQueue = new Queue(QUEUES.skills, { connection });
const once = { removeOnComplete: true, removeOnFail: true };

async function enqueueSync(playerId: string) {
  await redis.set(syncAgainKey(playerId), '1', 'EX', 3600);
  await syncQueue.add('sync-player', { playerId }, { jobId: `sync-${playerId}`, ...once });
}

async function enqueueAnalysis(playerId: string) {
  await analysisQueue.add('analyse-player', { playerId }, analysisJob(playerId));
}

// New games always reach the analysis queue, so its jobs also start the indexing; the fixed id
// keeps one indexing job at a time.
async function enqueueIndexing() {
  await systemQueue.add('index-positions', {}, { jobId: 'index-positions', ...once });
}

const repertoireAgainKey = (playerId: string) => `sparring:repertoire-again:${playerId}`;

// One job id per player keeps two rebuilds of a repertoire from running at once; a request made
// while one runs is kept in the key (never downgraded from dropping starters) and queued after it.
async function enqueueRepertoire(playerId: string, dropStarters = false) {
  const key = repertoireAgainKey(playerId);
  if (dropStarters) await redis.set(key, 'starters', 'EX', 86_400);
  else await redis.set(key, '1', 'EX', 86_400, 'NX');
  await profileQueue.add(
    'rebuild-repertoire',
    { playerId },
    { jobId: `repertoire-${playerId}`, delay: 5000, ...once },
  );
}

// The flag leaves redis when the run starts, so it goes into the job data for a stalled job's rerun.
async function runRepertoire(job: Job<{ playerId: string; dropStarters?: boolean }>) {
  const { playerId } = job.data;
  let dropStarters = job.data.dropStarters === true;
  if ((await redis.getdel(repertoireAgainKey(playerId))) === 'starters' && !dropStarters) {
    dropStarters = true;
    await job.updateData({ playerId, dropStarters });
  }
  await rebuildRepertoire(repertoire, positions, playerId, dropStarters);
}

async function enqueueProfile(playerId: string) {
  await profileQueue.add(
    'build-profile',
    { playerId },
    { jobId: `profile-${playerId}`, delay: 5000, ...once },
  );
}

// The API runs the scan, so its one Lichess tablebase queue serves every request. The delay
// lets the games of one import share a scan.
async function enqueueEndgameScan(playerId: string) {
  await endgamesQueue.add(
    'scan-endgames',
    { playerId },
    { ...endgameScanJob(playerId), delay: 5000 },
  );
}

async function enqueueSkills(playerId: string) {
  await redis.set(skillsAgainKey(playerId), '1', 'EX', 3600);
  await skillsQueue.add('rebuild-skills', { playerId }, skillsJob(playerId));
}

async function enqueueScout(scoutId: string, name: 'scout-fetch' | 'scout-analyse', delay = 0) {
  await scoutQueue.add(name, { scoutId }, { jobId: `${name}-${scoutId}`, delay, ...once });
}

const scoutWorker = new Worker<{ scoutId: string }, ScoutStep>(
  QUEUES.scout,
  (job) => {
    const deps = {
      store: scouts,
      fetch,
      log,
      engines: { standard: standardProvider, deep: provider, deepDepth: config.ANALYSIS_DEPTH },
      ...(human && { human }),
      ownAnalysisBusy: async () => {
        const counts = await analysisQueue.getJobCounts('waiting', 'active', 'delayed');
        return Object.values(counts).some((n) => n > 0);
      },
    };
    return job.name === 'scout-fetch'
      ? fetchScout(deps, job.data.scoutId)
      : analyseScoutGame(deps, job.data.scoutId);
  },
  // One scout at a time: its downloads share the sites' rate limits with the players' syncs.
  { connection, concurrency: 1, maxStalledCount: 10 },
);

const workers = [
  new Worker(
    QUEUES.system,
    (job) =>
      job.name === 'index-positions' ? indexPositions(positions) : processSystemJob(job, log),
    { connection },
  ),
  new Worker(
    QUEUES.sync,
    async (job) => {
      if (job.name === 'sync-active') {
        const ids = await store.activePlayers(config.SYNC_ACTIVE_DAYS);
        await Promise.all(ids.map(enqueueSync));
        return { queued: ids.length };
      }
      await redis.del(syncAgainKey(job.data.playerId));
      return syncPlayer(
        { store, fetch, log, maxGames: config.IMPORT_MAX_GAMES, enqueueAnalysis },
        job.data.playerId,
      );
    },
    // chess.com and Lichess both ask for one request at a time from a client.
    { connection, concurrency: 1 },
  ),
  new Worker(
    QUEUES.analysis,
    async (job) => {
      await enqueueIndexing();
      return analyseNextGame(
        {
          store: analyses,
          provider,
          ...(human && { human }),
          depth: config.ANALYSIS_DEPTH,
          log,
          onAnalysed: async (game, analysis) =>
            mistakes.saveMistakes(
              job.data.playerId,
              game.id,
              await withPuzzles(extractMistakes(game, analysis), analysis, provider),
            ),
        },
        job.data.playerId,
      );
    },
    // A restart during a game stalls the job; running it again only claims the next pending
    // game, so a few stalls must not fail it and stop the player's analysis.
    { connection, concurrency: config.ENGINE_POOL_BATCH, maxStalledCount: 10 },
  ),
  new Worker(
    QUEUES.profile,
    (job) =>
      job.name === 'rebuild-repertoire'
        ? runRepertoire(job)
        : rebuildProfile(mistakes, job.data.playerId),
    {
      connection,
      concurrency: 2,
    },
  ),
  new Worker(
    QUEUES.skills,
    async (job) => {
      await redis.del(skillsAgainKey(job.data.playerId));
      return rebuildSkills(skills, job.data.playerId);
    },
    { connection, concurrency: 2 },
  ),
  new Worker(
    QUEUES.puzzles,
    () =>
      importLichessPuzzles({
        store: lichessPuzzles,
        fetch,
        log,
        ...(config.PUZZLES_URL && { url: config.PUZZLES_URL }),
        ...(config.PUZZLES_LIMIT && { limit: config.PUZZLES_LIMIT }),
      }),
    // The import holds a 300 MB download open for minutes: one at a time, never retried at once.
    { connection, concurrency: 1, lockDuration: 120_000 },
  ),
  scoutWorker,
];

async function afterAnalysis(playerId: string, result: { gameId: string | null; more: boolean }) {
  // A game added after the job's last look was refused by the fixed id while the job ran.
  const more = result.more || (await analyses.hasPendingGames(playerId));
  if (more) await enqueueAnalysis(playerId);
  else await enqueueRepertoire(playerId);
  if (!result.gameId) return;
  await enqueueEndgameScan(playerId);
  await enqueueSkills(playerId);
  if (profileDue(await analyses.analysedCount(playerId), more)) {
    await enqueueProfile(playerId);
  }
}

// Repertoires filled from beginner starters before they came from games: rebuilt once from games,
// after every game is indexed so a starter move the games play is not taken for unplayed. The key
// is set once every job is queued, so a crash before then runs it again.
async function rebuildOnce() {
  if (await redis.get('once:repertoire-from-games')) return;
  for (const playerId of await positions.gamePlayers()) await enqueueRepertoire(playerId, true);
  await redis.set('once:repertoire-from-games', '1');
}

// A game saved while the indexing job finished its last batch was refused by the fixed id.
workers[0]!.on('completed', (job, result) => {
  if (job.name !== 'index-positions') return;
  positions
    .unindexedGames(1)
    .then((left) => (left.length > 0 ? enqueueIndexing() : rebuildOnce()))
    .catch((err: unknown) => log.error({ err }, 'could not queue the indexing again'));
  const { players } = result as Awaited<ReturnType<typeof indexPositions>>;
  Promise.all(players.map((id) => enqueueRepertoire(id))).catch((err: unknown) =>
    log.error({ err }, 'could not queue the repertoire rebuilds'),
  );
});

workers[3]!.on('completed', (job) => {
  if (job.name !== 'rebuild-repertoire') return;
  const { playerId } = job.data;
  redis
    .exists(repertoireAgainKey(playerId))
    .then((again) => (again ? enqueueRepertoire(playerId) : undefined))
    .catch((err: unknown) => log.error({ err, playerId }, 'could not queue the repertoire again'));
});

workers[1]!.on('completed', (job) => {
  if (job.name === 'sync-active') return;
  const { playerId } = job.data;
  redis
    .exists(syncAgainKey(playerId))
    .then((again) => (again ? enqueueSync(playerId) : undefined))
    .catch((err: unknown) => log.error({ err, playerId }, 'could not queue the sync again'));
});

workers[4]!.on('completed', (job) => {
  const { playerId } = job.data;
  redis
    .exists(skillsAgainKey(playerId))
    .then((again) => (again ? enqueueSkills(playerId) : undefined))
    .catch((err: unknown) => log.error({ err, playerId }, 'could not queue the skills again'));
});

workers[2]!.on('completed', (job, result) => {
  afterAnalysis(job.data.playerId, result).catch((err: unknown) =>
    log.error({ err, playerId: job.data.playerId }, 'could not queue the next job'),
  );
});
// The job is still active while this runs, so the next step is queued once it has left.
scoutWorker.on('completed', (job, result) => {
  if (!result.next) return;
  enqueueScout(job.data.scoutId, 'scout-analyse', result.delayMs).catch((err: unknown) =>
    log.error({ err, scoutId: job.data.scoutId }, 'could not queue the scout analysis'),
  );
});
await Promise.all((await analyses.resetRunning()).map(enqueueAnalysis));
for (const scout of await scouts.unfinished()) {
  await enqueueScout(scout.id, scout.status === 'analysing' ? 'scout-analyse' : 'scout-fetch');
}
await enqueueIndexing();

await syncQueue.upsertJobScheduler(
  'daily-sync',
  { pattern: '0 3 * * *', tz: 'UTC' },
  { name: 'sync-active' },
);
// Lichess publishes the puzzle database on the 1st of each month.
await puzzleQueue.upsertJobScheduler(
  'monthly-puzzles',
  { pattern: '0 5 2 * *', tz: 'UTC' },
  { name: 'import-puzzles' },
);
if ((await lichessPuzzles.count()) === 0) {
  await puzzleQueue.add('import-puzzles', {}, { jobId: 'import-puzzles', ...once });
}

for (const worker of workers) {
  worker.on('failed', (job, err) =>
    log.error({ queue: worker.name, jobId: job?.id, err }, 'job failed'),
  );
}
log.info({ queues: workers.map((w) => w.name) }, 'worker started');

async function shutdown(signal: string) {
  log.info({ signal }, 'shutting down');
  await Promise.all(workers.map((w) => w.close()));
  await Promise.all(
    [
      syncQueue,
      analysisQueue,
      profileQueue,
      systemQueue,
      puzzleQueue,
      scoutQueue,
      endgamesQueue,
      skillsQueue,
    ].map((queue) => queue.close()),
  );
  redis.disconnect();
  await pool.close();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
