import { createDb } from '@sparring/db';
import { sql } from 'drizzle-orm';
import { Redis } from 'ioredis';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const config = loadConfig();
const { db, close: closeDb } = createDb(config.DATABASE_URL);
const redis = new Redis(config.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1 });

const app = await buildApp(
  {
    webOrigin: config.WEB_ORIGIN,
    version: process.env.npm_package_version ?? '0.0.0',
    checks: {
      database: async () => {
        await db.execute(sql`select 1`);
      },
      redis: async () => {
        await redis.ping();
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

async function shutdown(signal: string) {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  redis.disconnect();
  await closeDb();
  process.exit(0);
}
process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

await app.listen({ host: config.API_HOST, port: config.API_PORT });
