import { anthropicModel, Coach, CoachBudget } from '@sparring/coach';
import { createDb } from '@sparring/db';
import { EnginePool } from '@sparring/engine';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { fallbackStore } from './coach/store.js';
import { poolEngine, poolLines } from './play/engine.js';

const config = loadConfig();
const { ping: pingDb, close: closeDb } = createDb(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });

let pool: EnginePool | null = null;
let engineError: unknown = null;
try {
  pool = await EnginePool.create({
    path: config.STOCKFISH_PATH,
    size: config.ENGINE_POOL_LIVE,
    options: { Threads: 1, Hash: 64 },
  });
} catch (err) {
  engineError = err;
}

const coachStore = fallbackStore(redis);
const coach = new Coach({
  model: config.ANTHROPIC_API_KEY ? anthropicModel(config.ANTHROPIC_API_KEY) : null,
  budget: new CoachBudget(coachStore, {
    messagesPerPlayer: config.COACH_MESSAGES_PER_PLAYER,
    tokensPerDay: config.COACH_DAILY_TOKEN_CAP,
  }),
  cache: coachStore,
  models: { fast: config.COACH_MODEL_FAST, deep: config.COACH_MODEL_DEEP },
});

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
    engine: pool && poolEngine(pool),
    coach: pool && { service: coach, engine: poolLines(pool, config.COACH_ANALYSIS_DEPTH) },
  },
  {
    logger: {
      level: config.LOG_LEVEL,
      ...(config.NODE_ENV === 'development' && { transport: { target: 'pino-pretty' } }),
    },
  },
);

if (!config.ANTHROPIC_API_KEY) {
  app.log.warn('ANTHROPIC_API_KEY is not set: the coach uses templates and engine facts only');
}
if (engineError) {
  app.log.error({ err: engineError, path: config.STOCKFISH_PATH }, 'Stockfish could not start');
}

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await pool?.close();
  redis.disconnect();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.API_HOST, port: config.API_PORT });
