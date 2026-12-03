import { Coach, CoachBudget, createCoachModel } from '@sparring/coach';
import {
  createDb,
  endgameRepo,
  endgameScanStore,
  gameRepo,
  goalRepo,
  progressRepo,
  lichessTrainingRepo,
  opportunityRepo,
  pitfallRepo,
  revengeRepo,
  playerRepo,
  scoutStore,
  positionIndex,
  repertoireRepo,
  thinkingRepo,
  trainingRepo,
} from '@sparring/db';
import { EnginePool, Maia3Client, syzygyOptions } from '@sparring/engine';
import { chesscomPlayer } from '@sparring/import';
import {
  LOCAL_TABLEBASE_MAX_PIECES,
  pieceCount,
  QUEUES,
  type PlayerProfile,
} from '@sparring/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { fallbackStore } from './coach/store.js';
import { startEndgameScans } from './endgames/queue.js';
import { LichessExplorer } from './explorer/lichess.js';
import { poolEngine, poolLines } from './play/engine.js';
import { lichessRating } from './players/rating.js';
import { PitfallFinder, type PitfallDeps } from './revenge/pitfalls.js';
import { localTablebase } from './tablebase/local.js';
import { Tablebase } from './tablebase/tablebase.js';

const config = loadConfig();
const { db, ping: pingDb, close: closeDb } = createDb(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
const syncQueue = new Queue(QUEUES.sync, { connection: { url: config.REDIS_URL } });
const analysisQueue = new Queue(QUEUES.analysis, { connection: { url: config.REDIS_URL } });
const scoutQueue = new Queue(QUEUES.scout, { connection: { url: config.REDIS_URL } });
// One queued job per player; removing finished jobs frees the id for the next one.
const once = { removeOnComplete: true, removeOnFail: true };
const players = playerRepo(db);
const games = gameRepo(db);
const opportunities = opportunityRepo(db);
const revenge = revengeRepo(db);
const training = trainingRepo(db);
const endgames = endgameRepo(db);
const scouts = scoutStore(db);

const syzygy = syzygyOptions(config.SYZYGY_PATH);
let pool: EnginePool | null = null;
let engineError: unknown = null;
try {
  pool = await EnginePool.create({
    path: config.STOCKFISH_PATH,
    size: config.ENGINE_POOL_LIVE,
    options: { Threads: 1, Hash: 64, ...syzygy },
  });
} catch (err) {
  engineError = err;
}

const maia = config.MAIA3_URL ? new Maia3Client({ url: config.MAIA3_URL, timeoutMs: 3000 }) : null;

const cacheStore = fallbackStore(redis);
const coachModel = createCoachModel({
  provider: config.COACH_PROVIDER,
  apiKey: config.COACH_API_KEY,
  baseURL: config.COACH_BASE_URL,
});
const coach = new Coach({
  model: coachModel,
  budget: new CoachBudget(cacheStore, {
    messagesPerPlayer: config.COACH_MESSAGES_PER_PLAYER,
    tokensPerDay: config.COACH_DAILY_TOKEN_CAP,
  }),
  cache: cacheStore,
  models: { fast: config.COACH_MODEL_FAST, deep: config.COACH_MODEL_DEEP },
});

const lichessExplorer = config.LICHESS_TOKEN
  ? new LichessExplorer({
      token: config.LICHESS_TOKEN,
      cache: cacheStore,
      baseUrl: config.LICHESS_EXPLORER_URL,
    })
  : null;

const tablebase = new Tablebase({
  cache: cacheStore,
  baseUrl: config.LICHESS_TABLEBASE_URL,
  ...(pool && syzygy.SyzygyPath && { local: localTablebase(pool) }),
});

const batchTablebase = pool && syzygy.SyzygyPath ? localTablebase(pool, 'batch') : null;
const endgameScans = startEndgameScans({
  redisUrl: config.REDIS_URL,
  store: endgameScanStore(db),
  // The local files answer up to 5 pieces without spending the Lichess rate limit.
  probe: async (fen) =>
    (batchTablebase &&
      pieceCount(fen) <= LOCAL_TABLEBASE_MAX_PIECES &&
      (await batchTablebase(fen))) ||
    tablebase.probe(fen, { priority: 'low' }),
  log: () => app.log,
});

const pitfallStore = pitfallRepo(db);
const pitfalls: PitfallDeps = {
  finder: new PitfallFinder({
    repo: pitfallStore,
    explorer:
      lichessExplorer &&
      (({ fen, rating }) =>
        lichessExplorer.position({ db: 'lichess', fen, rating }, { priority: 'low' })),
    lines: pool && poolLines(pool, config.COACH_ANALYSIS_DEPTH, 'batch'),
    get log() {
      return app.log;
    },
  }),
  record: pitfallStore.recordEncounter,
  rating: async (playerId) => lichessRating(await games.playerRating(playerId, null)),
};

const app = await buildApp(
  {
    webOrigin: config.WEB_ORIGIN,
    version: process.env.npm_package_version ?? '0.0.0',
    checks: {
      database: pingDb,
      redis: async () => {
        await redis.ping();
      },
      engine: async () => {
        if (!pool) throw new Error('Stockfish is not running');
      },
    },
    engine:
      pool &&
      poolEngine(pool, {
        maia,
        explorer:
          lichessExplorer && ((request) => lichessExplorer.position({ db: 'lichess', ...request })),
        // The game goes on with Stockfish held to the rating.
        onMaiaError: (err) => app.log.warn({ err }, 'Maia-3 failed, Stockfish plays instead'),
        onExplorerError: (err) =>
          app.log.warn({ err }, 'the explorer failed, a revenge opponent plays its own move'),
      }),
    coach: pool && {
      service: coach,
      engine: poolLines(pool, config.COACH_ANALYSIS_DEPTH),
      human: maia && ((positions) => maia.policy(positions).then((r) => r.map((p) => p.moves))),
    },
    players: {
      repo: players,
      jobs: {
        sync: async (playerId) => {
          await syncQueue.add('sync-player', { playerId }, { jobId: `sync-${playerId}`, ...once });
        },
      },
      chesscomExists: async (username) => !!(await chesscomPlayer(fetch, username)),
    },
    games: {
      games,
      chances: opportunities,
      lichess: lichessTrainingRepo(db),
      players,
      coach: { service: coach, summariesPerDay: config.COACH_SUMMARIES_PER_DAY },
      jobs: {
        analyse: async (playerId) => {
          await analysisQueue.add(
            'analyse-player',
            { playerId },
            { jobId: `analyse-${playerId}`, ...once },
          );
        },
      },
    },
    explorer: { lichess: lichessExplorer, positions: positionIndex(db), players },
    repertoire: {
      repo: repertoireRepo(db),
      players,
      explorer: lichessExplorer,
      positions: positionIndex(db),
    },
    chances: {
      players,
      repo: opportunities,
      profile: (playerId) => games.profile(playerId) as Promise<PlayerProfile | null>,
      rating: games.playerRating,
      lines: pool && poolLines(pool, config.COACH_ANALYSIS_DEPTH),
    },
    revenge,
    pitfalls,
    scouts,
    training,
    revengeOverview: { repo: revenge, players, pitfalls },
    thinking: { repo: thinkingRepo(db), players },
    plan: {
      repo: training,
      players,
      games,
      repertoire: repertoireRepo(db),
      endgames,
    },
    goals: { repo: goalRepo(db), players, training, games },
    progress: { repo: progressRepo(db), players, games },
    tablebase: { tablebase },
    endgames: { repo: endgames, players },
    scouting: {
      store: scouts,
      players,
      jobs: {
        scout: async (scoutId, action) => {
          const name = action === 'fetch' ? 'scout-fetch' : 'scout-analyse';
          await scoutQueue.add(name, { scoutId }, { jobId: `${name}-${scoutId}`, ...once });
        },
      },
    },
  },
  {
    logger: {
      level: config.LOG_LEVEL,
      ...(config.NODE_ENV === 'development' && { transport: { target: 'pino-pretty' } }),
    },
  },
);

if (!coachModel) {
  app.log.warn(
    `No key or base URL for COACH_PROVIDER=${config.COACH_PROVIDER}: the coach uses templates and engine facts only`,
  );
}
if (!lichessExplorer) {
  app.log.warn("No LICHESS_TOKEN: the opening explorer only shows the player's own games");
}
if (!maia) app.log.warn('No MAIA3_URL: human-like opponents play with Stockfish');
if (!syzygy.SyzygyPath) {
  app.log.warn(
    `No Syzygy files in ${config.SYZYGY_PATH}: endgames need the Lichess tablebase (pnpm syzygy:download)`,
  );
}
if (engineError) {
  app.log.error({ err: engineError, path: config.STOCKFISH_PATH }, 'Stockfish could not start');
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await endgameScans.close();
  await pool?.close();
  await Promise.all([syncQueue.close(), analysisQueue.close(), scoutQueue.close()]);
  redis.disconnect();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.API_HOST, port: config.API_PORT });

endgameScans
  .backfill()
  .then((players) => {
    if (players > 0) app.log.info({ players }, 'queued endgame scans');
  })
  .catch((err: unknown) => app.log.error({ err }, 'could not queue the endgame scans'));
