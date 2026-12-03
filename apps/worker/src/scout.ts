// Asks the worker to scout a player: pnpm scout <chesscom|lichess> <username> [quick|standard|deep]
import { createDb, scoutStore } from '@sparring/db';
import { QUEUES, SCOUT_DEPTHS, SCOUT_SOURCES, scoutAction } from '@sparring/shared';
import { Queue } from 'bullmq';
import { z } from 'zod';
import { loadConfig } from './config.js';

const [source, username, depth] = z
  .tuple([z.enum(SCOUT_SOURCES), z.string().min(1), z.enum(SCOUT_DEPTHS).default('quick')])
  .parse(process.argv.slice(2));
const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL, { max: 1 });
const queue = new Queue(QUEUES.scout, {
  connection: { url: config.REDIS_URL, maxRetriesPerRequest: null },
});
try {
  const { scout, action } = await scoutStore(db).request(source, username, depth, (current) =>
    scoutAction(current, depth, new Date()),
  );
  if (action) {
    const name = action === 'fetch' ? 'scout-fetch' : 'scout-analyse';
    await queue.add(
      name,
      { scoutId: scout.id },
      { jobId: `${name}-${scout.id}`, removeOnComplete: true, removeOnFail: true },
    );
  }
  console.log(`${scout.id} ${scout.status} ${scout.depth} ${action ?? 'nothing to run'}`);
} finally {
  await queue.close();
  await close();
}
