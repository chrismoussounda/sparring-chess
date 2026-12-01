import { z } from 'zod';

const configSchema = z.object({
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  REDIS_URL: z.string().url(),
  DATABASE_URL: z.string().url(),
  IMPORT_MAX_GAMES: z.coerce.number().int().positive().default(300),
  SYNC_ACTIVE_DAYS: z.coerce.number().int().positive().default(30),
});

export type Config = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
