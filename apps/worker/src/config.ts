import { z } from 'zod';

const configSchema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  REDIS_URL: z.string().url(),
  DATABASE_URL: z.string().url(),
  IMPORT_MAX_GAMES: z.coerce.number().int().positive().default(300),
  SYNC_ACTIVE_DAYS: z.coerce.number().int().positive().default(30),
  STOCKFISH_PATH: z.string().default('../../.engines/stockfish'),
  SYZYGY_PATH: z.string().default('../../.engines/syzygy'),
  ENGINE_POOL_BATCH: z.coerce.number().int().positive().default(2),
  ANALYSIS_DEPTH: z.coerce.number().int().min(8).max(30).default(18),
  MAIA3_URL: z.string().url().optional(),
  PUZZLES_URL: z.string().url().optional(),
  /** Loads only this many Lichess puzzles: a small sample for development machines. */
  PUZZLES_LIMIT: z.coerce.number().int().positive().optional(),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
