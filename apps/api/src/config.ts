import { COACH_PROVIDERS, DEFAULT_COACH_MODELS } from '@sparring/coach';
import { z } from 'zod';

const encryptionKey = (name: string) =>
  z
    .string()
    .regex(/^[0-9a-f]{64}$/i, `${name} must be 64 hex characters (32 bytes)`)
    .transform((hex) => Buffer.from(hex, 'hex'))
    .optional();

const configSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
  WEB_DIR: z.string().min(1).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  STOCKFISH_PATH: z.string().default('../../.engines/stockfish'),
  SYZYGY_PATH: z.string().default('../../.engines/syzygy'),
  ENGINE_POOL_LIVE: z.coerce.number().int().positive().default(2),
  MAIA3_URL: z.string().url().optional(),
  COACH_ANALYSIS_DEPTH: z.coerce.number().int().min(6).max(30).default(14),
  COACH_PROVIDER: z.enum(COACH_PROVIDERS).default('anthropic'),
  COACH_API_KEY: z.string().min(1).optional(),
  COACH_BASE_URL: z.string().url().optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  COACH_MODEL_FAST: z.string().min(1).optional(),
  COACH_MODEL_DEEP: z.string().min(1).optional(),
  COACH_MESSAGES_PER_PLAYER: z.coerce.number().int().nonnegative().default(20),
  COACH_PROXY_CALLS_PER_ACCOUNT: z.coerce.number().int().nonnegative().default(60),
  COACH_DAILY_TOKEN_CAP: z.coerce.number().int().nonnegative().default(2_000_000),
  VOICE_GOOGLE_API_KEY: z.string().min(1).optional(),
  VOICE_GOOGLE_URL: z.string().url().default('https://eu-texttospeech.googleapis.com'),
  VOICE_CHARACTERS_PER_MONTH: z.coerce.number().int().nonnegative().default(900_000),
  VOICE_CHARACTERS_PER_ACCOUNT: z.coerce.number().int().nonnegative().default(10_000),
  COACH_SUMMARIES_PER_DAY: z.coerce.number().int().nonnegative().default(1),
  COACH_THREES_PER_DAY: z.coerce.number().int().nonnegative().default(3),
  BYOK_ENCRYPTION_KEY: encryptionKey('BYOK_ENCRYPTION_KEY'),
  LICHESS_TOKEN: z.string().min(1).optional(),
  /** Without LICHESS_TOKEN: where the desktop app keeps the token of the Lichess account it connects. */
  LICHESS_TOKEN_FILE: z.string().min(1).optional(),
  LICHESS_TOKEN_KEY: encryptionKey('LICHESS_TOKEN_KEY'),
  /** On the desktop app: the website whose accounts it connects to, and what that takes. */
  ONLINE_URL: z.string().url().optional(),
  ONLINE_TOKEN_FILE: z.string().min(1).optional(),
  ONLINE_TOKEN_KEY: encryptionKey('ONLINE_TOKEN_KEY'),
  WINDOW_KEY: z.string().min(32).optional(),
  LICHESS_EXPLORER_URL: z.string().url().default('https://explorer.lichess.org'),
  LICHESS_TABLEBASE_URL: z.string().url().default('https://tablebase.lichess.ovh'),
  SESSION_SECRET: z.string().min(32).optional(),
  SMTP_URL: z.string().url().optional(),
  MAIL_FROM: z.string().min(3).default('Sparring <no-reply@localhost>'),
  API_PUBLIC_URL: z.string().url().optional(),
  GOOGLE_CLIENT_ID: z.string().min(1).optional(),
  GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
  LICHESS_CLIENT_ID: z.string().min(1).default('sparring'),
  // Who may set X-Forwarded-For: true, or addresses (e.g. loopback, 10.0.0.0/8).
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (!value) return undefined;
      if (value === 'false') return false;
      if (/^\d+$/.test(value)) {
        ctx.addIssue({
          code: 'custom',
          message: 'TRUST_PROXY takes true, false or proxy addresses, not a hop count',
        });
        return z.NEVER;
      }
      return value === 'true' || value;
    }),
});

// Development only: anyone can read it here, so it signs nothing worth stealing.
const DEV_SESSION_SECRET = 'sparring-development-session-secret';

const withDefaults = configSchema.transform((env, ctx) => {
  const defaults = DEFAULT_COACH_MODELS[env.COACH_PROVIDER];
  const fast = env.COACH_MODEL_FAST ?? defaults?.fast;
  const deep = env.COACH_MODEL_DEEP ?? defaults?.deep;
  if (!fast || !deep) {
    ctx.addIssue({
      code: 'custom',
      message: `COACH_MODEL_FAST and COACH_MODEL_DEEP are required with COACH_PROVIDER=${env.COACH_PROVIDER}`,
    });
    return z.NEVER;
  }
  if (!env.SESSION_SECRET && env.NODE_ENV === 'production') {
    ctx.addIssue({ code: 'custom', message: 'SESSION_SECRET is required in production' });
    return z.NEVER;
  }
  // Behind a TLS proxy the secure session cookie is only set when the forwarded protocol is
  // trusted, and rate limits would see one address for everyone.
  if (env.TRUST_PROXY === undefined && env.NODE_ENV === 'production') {
    ctx.addIssue({
      code: 'custom',
      message:
        'TRUST_PROXY is required in production: e.g. loopback behind Caddy, or false when the API serves HTTPS itself',
    });
    return z.NEVER;
  }
  if (!env.GOOGLE_CLIENT_ID !== !env.GOOGLE_CLIENT_SECRET) {
    ctx.addIssue({
      code: 'custom',
      message: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET go together',
    });
    return z.NEVER;
  }
  if (!env.LICHESS_TOKEN_FILE !== !env.LICHESS_TOKEN_KEY) {
    ctx.addIssue({
      code: 'custom',
      message: 'LICHESS_TOKEN_FILE and LICHESS_TOKEN_KEY go together',
    });
    return z.NEVER;
  }
  const online = [env.ONLINE_URL, env.ONLINE_TOKEN_FILE, env.ONLINE_TOKEN_KEY, env.WINDOW_KEY];
  if (online.some(Boolean) && !online.every(Boolean)) {
    ctx.addIssue({
      code: 'custom',
      message: 'ONLINE_URL, ONLINE_TOKEN_FILE, ONLINE_TOKEN_KEY and WINDOW_KEY go together',
    });
    return z.NEVER;
  }
  return {
    ...env,
    // The web proxies the API under /api, so the browser reaches it there by default.
    API_PUBLIC_URL: env.API_PUBLIC_URL ?? `${env.WEB_ORIGIN}/api`,
    SESSION_SECRET: env.SESSION_SECRET ?? DEV_SESSION_SECRET,
    TRUST_PROXY: env.TRUST_PROXY ?? false,
    // The session library drops a secure cookie on a plain-HTTP request, as the desktop app makes.
    SESSION_COOKIE_SECURE:
      env.NODE_ENV === 'production' && new URL(env.WEB_ORIGIN).protocol === 'https:',
    COACH_API_KEY:
      env.COACH_API_KEY ?? (env.COACH_PROVIDER === 'anthropic' ? env.ANTHROPIC_API_KEY : undefined),
    COACH_MODEL_FAST: fast,
    COACH_MODEL_DEEP: deep,
  };
});

export type Config = z.output<typeof withDefaults>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = withDefaults.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
