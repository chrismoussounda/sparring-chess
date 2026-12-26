import {
  analysisStore,
  createDb,
  deleteExpired,
  keyValueRepo,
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
  jobs,
  QUEUES,
  schedule,
  startQueues,
  work,
  type JobData,
  type QueueName,
} from '@sparring/queue';
import { SCOUT_ENGINE } from '@sparring/shared';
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
import { analyseScoutGame, fetchScout } from './jobs/scout.js';
import { syncPlayer } from './jobs/sync.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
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
  min: 0,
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

const boss = await startQueues(config.DATABASE_URL, (err) => log.error({ err }, 'queue error'), {
  max: 4,
});
const queue = jobs(boss);
const flags = keyValueRepo(db);

async function handle<Q extends QueueName>(
  name: Q,
  concurrency: number,
  handler: (data: JobData[Q]) => Promise<unknown>,
) {
  await work(boss, name, concurrency, async (job) => {
    try {
      return await handler(job.data);
    } catch (err) {
      log.error({ queue: name, jobId: job.id, retryCount: job.retryCount, err }, 'job failed');
      throw err;
    }
  });
}

const logged =
  (what: string, context: object = {}) =>
  (err: unknown) =>
    log.error({ err, ...context }, `could not queue ${what}`);

async function afterAnalysis(playerId: string, result: { gameId: string | null; more: boolean }) {
  // A game added after the job's last look waits for the next run, which only this can queue.
  const more = result.more || (await analyses.hasPendingGames(playerId));
  if (more) await queue.analysis(playerId);
  else await queue.repertoire(playerId);
  if (!result.gameId) return;
  // The API runs the scan, so its one Lichess tablebase queue serves every request. The delay
  // lets the games of one import share a scan.
  await queue.endgameScan(playerId, 5);
  await queue.skills(playerId);
  if (profileDue(await analyses.analysedCount(playerId), more)) await queue.profile(playerId);
}

const REPERTOIRE_FROM_GAMES = 'once:repertoire-from-games';

// Repertoires filled from beginner starters before they came from games: rebuilt once from games,
// after every game is indexed so a starter move the games play is not taken for unplayed. The flag
// is set once every job is queued, so a crash before then runs it again.
async function rebuildOnce() {
  if (await flags.get(REPERTOIRE_FROM_GAMES)) return;
  for (const playerId of await positions.gamePlayers()) await queue.repertoire(playerId, true);
  await flags.incrby(REPERTOIRE_FROM_GAMES, 1);
}

await handle(QUEUES.system, 1, async (data) => {
  if (data.kind === 'cleanup') return deleteExpired(db);
  const result = await indexPositions(positions);
  // Games saved while the last batch ran wait for the next run.
  const left = await positions.unindexedGames(1);
  await (left.length > 0 ? queue.indexing() : rebuildOnce()).catch(logged('the indexing again'));
  await Promise.all(result.players.map((id) => queue.repertoire(id))).catch(
    logged('the repertoire rebuilds'),
  );
  return result;
});

// chess.com and Lichess both ask for one request at a time from a client.
await handle(QUEUES.sync, 1, async (data) => {
  if (data.kind === 'sync-active') {
    const ids = await store.activePlayers(config.SYNC_ACTIVE_DAYS);
    await Promise.all(ids.map((id) => queue.sync(id)));
    return { queued: ids.length };
  }
  return syncPlayer(
    {
      store,
      fetch,
      log,
      maxGames: config.IMPORT_MAX_GAMES,
      enqueueAnalysis: async (playerId) => void (await queue.analysis(playerId)),
    },
    data.playerId,
    data.older === true,
  );
});

let analysing = 0;

await handle(QUEUES.analysis, config.ENGINE_POOL_BATCH, async ({ playerId }) => {
  analysing += 1;
  try {
    await queue.indexing();
    const result = await analyseNextGame(
      {
        store: analyses,
        provider,
        ...(human && { human }),
        depth: config.ANALYSIS_DEPTH,
        log,
        onAnalysed: async (game, analysis) =>
          mistakes.saveMistakes(
            playerId,
            game.id,
            await withPuzzles(extractMistakes(game, analysis), analysis, provider),
          ),
      },
      playerId,
    );
    await afterAnalysis(playerId, result).catch(logged('the next job', { playerId }));
    return result;
  } finally {
    analysing -= 1;
  }
});

await handle(QUEUES.profile, 2, (data) =>
  data.kind === 'rebuild-repertoire'
    ? rebuildRepertoire(repertoire, positions, data.playerId, data.dropStarters === true)
    : rebuildProfile(mistakes, data.playerId),
);

await handle(QUEUES.skills, 2, ({ playerId }) => rebuildSkills(skills, playerId));

await handle(QUEUES.puzzles, 1, () =>
  importLichessPuzzles({
    store: lichessPuzzles,
    fetch,
    log,
    ...(config.PUZZLES_URL && { url: config.PUZZLES_URL }),
    ...(config.PUZZLES_LIMIT && { limit: config.PUZZLES_LIMIT }),
  }),
);

// One scout at a time: its downloads share the sites' rate limits with the players' syncs.
await handle(QUEUES.scout, 1, async ({ kind, scoutId }) => {
  const deps = {
    store: scouts,
    fetch,
    log,
    engines: { standard: standardProvider, deep: provider, deepDepth: config.ANALYSIS_DEPTH },
    ...(human && { human }),
    ownAnalysisBusy: async () => {
      // Counted live: getQueue's counts are refreshed only once a minute.
      if (analysing > 0) return true;
      return (await boss.findJobs(QUEUES.analysis, { queued: true, limit: 1 })).length > 0;
    },
  };
  const result =
    kind === 'scout-fetch'
      ? await fetchScout(deps, scoutId)
      : await analyseScoutGame(deps, scoutId);
  if (result.next) {
    await queue
      .scout(scoutId, 'analyse', Math.ceil((result.delayMs ?? 0) / 1000))
      .catch(logged('the scout analysis', { scoutId }));
  }
  return result;
});

await Promise.all((await analyses.resetRunning()).map((id) => queue.analysis(id)));
for (const scout of await scouts.unfinished()) {
  await queue.scout(scout.id, scout.status === 'analysing' ? 'analyse' : 'fetch');
}
await queue.indexing();
await schedule(boss);
if ((await lichessPuzzles.count()) === 0) await queue.puzzles();

log.info({ queues: Object.values(QUEUES) }, 'worker started');

async function shutdown(signal: string) {
  log.info({ signal }, 'shutting down');
  await boss.stop({ graceful: true, timeout: 30_000 });
  await pool.close();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));
