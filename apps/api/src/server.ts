import {
  checkOpenAICompatibleKey,
  Coach,
  CoachBudget,
  createCoachModel,
  publicFetch,
} from '@sparring/coach';
import {
  accountRepo,
  createDb,
  endgameRepo,
  endgameScanStore,
  gameRepo,
  goalRepo,
  keyValueRepo,
  placementRepo,
  lessonRepo,
  visionRepo,
  guideRepo,
  reviewRepo,
  adaptiveRepo,
  progressRepo,
  skillRepo,
  exportRepo,
  lichessTrainingRepo,
  opportunityRepo,
  pitfallRepo,
  revengeRepo,
  playerRepo,
  scoutStore,
  sessionRepo,
  positionIndex,
  repertoireRepo,
  thinkingRepo,
  trainingRepo,
} from '@sparring/db';
import { EnginePool, Maia3Client, syzygyOptions } from '@sparring/engine';
import { chesscomPlayer } from '@sparring/import';
import {
  analysisJob,
  QUEUES,
  skillsAgainKey,
  syncAgainKey,
  skillsJob,
  type PlayerProfile,
} from '@sparring/shared';
import { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { ownCoach } from './auth/coachKey.js';
import { logMailer, smtpMailer } from './auth/mailer.js';
import { googleProvider, lichessProvider } from './auth/oauth.js';
import { argon2Passwords } from './auth/passwords.js';
import { SESSION_TTL_MS } from './auth/sessions.js';
import { pgSessionEpochs, pgSessionStore } from './auth/store.js';
import { loadConfig } from './config.js';
import { cachedLines } from './coach/cachedLines.js';
import { fallbackStore } from './coach/store.js';
import { startEndgameScans } from './endgames/queue.js';
import { LichessExplorer } from './explorer/lichess.js';
import { poolEngine, poolLines } from './play/engine.js';
import { lichessRating } from './players/rating.js';
import { PitfallFinder, type PitfallDeps } from './revenge/pitfalls.js';
import { localTablebase, localThenLichess } from './tablebase/local.js';
import { Tablebase } from './tablebase/tablebase.js';

const config = loadConfig();
const { db, ping: pingDb, close: closeDb } = createDb(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });
const syncQueue = new Queue(QUEUES.sync, { connection: { url: config.REDIS_URL } });
const analysisQueue = new Queue(QUEUES.analysis, { connection: { url: config.REDIS_URL } });
const scoutQueue = new Queue(QUEUES.scout, { connection: { url: config.REDIS_URL } });
const skillsQueue = new Queue(QUEUES.skills, { connection: { url: config.REDIS_URL } });
// One queued job per player; removing finished jobs frees the id for the next one.
const once = { removeOnComplete: true, removeOnFail: true };
const players = playerRepo(db);
const games = gameRepo(db);
const opportunities = opportunityRepo(db);
const revenge = revengeRepo(db);
const training = trainingRepo(db);
const adaptive = { repo: adaptiveRepo(db), placements: placementRepo(db) };
const skills = skillRepo(db);
const endgames = endgameRepo(db);
const scouts = scoutStore(db);
const accounts = accountRepo(db);
const enqueueSkills = async (playerId: string) => {
  await redis.set(skillsAgainKey(playerId), '1', 'EX', 3600);
  await skillsQueue.add('rebuild-skills', { playerId }, skillsJob(playerId));
};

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

const cacheStore = fallbackStore(keyValueRepo(db));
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
  ...(pool && syzygy.SyzygyPath && { local: localTablebase(pool, syzygy.SyzygyPath) }),
});

const batchTablebase =
  pool && syzygy.SyzygyPath ? localTablebase(pool, syzygy.SyzygyPath, 'batch') : null;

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
          await redis.set(syncAgainKey(playerId), '1', 'EX', 3600);
          await syncQueue.add('sync-player', { playerId }, { jobId: `sync-${playerId}`, ...once });
        },
        analyse: async (playerId) => {
          await analysisQueue.add('analyse-player', { playerId }, analysisJob(playerId));
        },
        skills: enqueueSkills,
      },
      chesscomExists: async (username) => !!(await chesscomPlayer(fetch, username)),
    },
    games: {
      games,
      chances: opportunities,
      lichess: lichessTrainingRepo(db),
      players,
      training,
      badges: skills,
      coach: {
        service: coach,
        summariesPerDay: config.COACH_SUMMARIES_PER_DAY,
        threesPerDay: config.COACH_THREES_PER_DAY,
      },
      jobs: {
        analyse: async (playerId) => {
          await analysisQueue.add('analyse-player', { playerId }, analysisJob(playerId));
        },
        skills: enqueueSkills,
      },
    },
    explorer: { lichess: lichessExplorer, positions: positionIndex(db), players },
    repertoire: {
      repo: repertoireRepo(db),
      players,
      explorer: lichessExplorer,
      positions: positionIndex(db),
      coach: pool && {
        service: coach,
        engine: cachedLines(
          poolLines(pool, config.COACH_ANALYSIS_DEPTH, 'batch'),
          cacheStore,
          `d${config.COACH_ANALYSIS_DEPTH}`,
        ),
      },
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
    support: { players, warnings: training, guide: guideRepo(db) },
    revengeOverview: { repo: revenge, players, pitfalls },
    thinking: { repo: thinkingRepo(db), players },
    plan: {
      repo: training,
      players,
      games,
      repertoire: repertoireRepo(db),
      endgames,
      lessons: lessonRepo(db),
      placements: placementRepo(db),
      vision: visionRepo(db),
    },
    goals: { repo: goalRepo(db), players, training, games },
    placement: { repo: placementRepo(db), players, adaptive },
    adaptive: { ...adaptive, players },
    progress: { repo: progressRepo(db), players, games },
    skills: { repo: skills, players },
    badges: skills,
    estimate: skills,
    exports: { repo: exportRepo(db), players },
    tablebase: { tablebase },
    endgames: { repo: endgames, players },
    learn: {
      repo: lessonRepo(db),
      placements: adaptive.placements,
      players,
      vision: visionRepo(db),
      jobs: { skills: enqueueSkills },
    },
    vision: { repo: visionRepo(db), players },
    review: { repo: reviewRepo(db), players, repertoire: repertoireRepo(db) },
    auth: {
      sessions: {
        secret: config.SESSION_SECRET,
        secure: config.NODE_ENV === 'production',
        webOrigin: config.WEB_ORIGIN,
        store: pgSessionStore(sessionRepo(db), SESSION_TTL_MS),
        epochs: pgSessionEpochs(sessionRepo(db)),
        accounts,
      },
      account: {
        accounts,
        passwords: argon2Passwords(),
        mail: config.SMTP_URL
          ? smtpMailer(config.SMTP_URL, config.MAIL_FROM)
          : (mail) => logMailer(app.log)(mail),
        webOrigin: config.WEB_ORIGIN,
        coachKeys: !!config.BYOK_ENCRYPTION_KEY,
      },
      chesscom: {
        accounts,
        players,
        location: async (username) => (await chesscomPlayer(fetch, username))?.location,
      },
      oauth: {
        accounts,
        providers: [
          ...(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET
            ? [
                googleProvider({
                  clientId: config.GOOGLE_CLIENT_ID,
                  clientSecret: config.GOOGLE_CLIENT_SECRET,
                  fetch,
                }),
              ]
            : []),
          lichessProvider({ clientId: config.LICHESS_CLIENT_ID, fetch }),
        ],
        apiUrl: config.API_PUBLIC_URL,
        webOrigin: config.WEB_ORIGIN,
      },
      coachKey: {
        accounts,
        secret: config.BYOK_ENCRYPTION_KEY ?? null,
        check: ({ baseUrl, key, model }) =>
          checkOpenAICompatibleKey({ baseURL: baseUrl, apiKey: key, model, fetch: publicFetch }),
      },
    },
    ownCoach:
      config.BYOK_ENCRYPTION_KEY &&
      ownCoach({
        accounts,
        secret: config.BYOK_ENCRYPTION_KEY,
        coach,
        get log() {
          return app.log;
        },
      }),
    rateLimits: true,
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
    trustProxy: config.TRUST_PROXY,
    logger: {
      level: config.LOG_LEVEL,
      ...(config.NODE_ENV === 'development' && { transport: { target: 'pino-pretty' } }),
    },
  },
);

// Started once the app exists: its jobs log through it.
const endgameScans = startEndgameScans({
  redisUrl: config.REDIS_URL,
  store: endgameScanStore(db),
  // The local files answer up to 5 pieces without spending the Lichess rate limit.
  probe: localThenLichess(batchTablebase, (fen) => tablebase.probe(fen, { priority: 'low' })),
  log: app.log,
});

if (!coachModel) {
  app.log.warn(
    `No key or base URL for COACH_PROVIDER=${config.COACH_PROVIDER}: the coach uses templates and engine facts only`,
  );
}
if (!lichessExplorer) {
  app.log.warn("No LICHESS_TOKEN: the opening explorer only shows the player's own games");
}
if (!config.SMTP_URL) app.log.warn('No SMTP_URL: account mails are written to this log');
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
  await Promise.all(
    [syncQueue, analysisQueue, scoutQueue, skillsQueue].map((queue) => queue.close()),
  );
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
