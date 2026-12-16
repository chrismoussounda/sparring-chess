// Asks the worker to scout a player: pnpm scout <chesscom|lichess> <username> [quick|standard|deep]
import { createDb, scoutStore } from '@sparring/db';
import { jobs, startQueues } from '@sparring/queue';
import { SCOUT_DEPTHS, SCOUT_SOURCES, scoutAction } from '@sparring/shared';
import { z } from 'zod';
import { loadConfig } from './config.js';

const [source, username, depth] = z
  .tuple([z.enum(SCOUT_SOURCES), z.string().min(1), z.enum(SCOUT_DEPTHS).default('quick')])
  .parse(process.argv.slice(2));
const config = loadConfig();
const { db, close } = createDb(config.DATABASE_URL, { max: 1 });
const boss = await startQueues(config.DATABASE_URL, (err) => console.error(err), { max: 1 });
try {
  const { scout, action } = await scoutStore(db).request(source, username, depth, (current) =>
    scoutAction(current, depth, new Date()),
  );
  if (action) await jobs(boss).scout(scout.id, action);
  console.log(`${scout.id} ${scout.status} ${scout.depth} ${action ?? 'nothing to run'}`);
} finally {
  await boss.stop();
  await close();
}
