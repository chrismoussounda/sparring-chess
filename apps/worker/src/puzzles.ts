// Loads the Lichess puzzle database now, without waiting for the worker's monthly job.
import { createDb, lichessPuzzleStore } from '@sparring/db';
import { pino } from 'pino';
import { loadConfig } from './config.js';
import { importLichessPuzzles } from './jobs/lichessPuzzles.js';

const config = loadConfig();
const log = pino({ level: config.LOG_LEVEL });
const { db, close } = createDb(config.DATABASE_URL, { max: 2 });
try {
  await importLichessPuzzles({
    store: lichessPuzzleStore(db),
    fetch,
    log,
    ...(config.PUZZLES_URL && { url: config.PUZZLES_URL }),
    ...(config.PUZZLES_LIMIT && { limit: config.PUZZLES_LIMIT }),
  });
} finally {
  await close();
}
