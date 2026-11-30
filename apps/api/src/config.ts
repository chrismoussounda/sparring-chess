import { z } from 'zod';

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  STOCKFISH_PATH: z.string().default('../../.engines/stockfish'),
  ENGINE_POOL_LIVE: z.coerce.number().int().positive().default(2),
  COACH_ANALYSIS_DEPTH: z.coerce.number().int().min(6).max(30).default(14),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  COACH_MODEL_FAST: z.string().default('claude-haiku-5-5'),
  COACH_MODEL_DEEP: z.string().default('claude-sonnet-5-5'),
  COACH_MESSAGES_PER_PLAYER: z.coerce.number().int().nonnegative().default(20),
  COACH_DAILY_TOKEN_CAP: z.coerce.number().int().nonnegative().default(2_000_000),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
