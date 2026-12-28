import rateLimit, { normalizeIP, type RateLimitOptions } from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

interface Limit {
  max: number;
  timeWindow: number;
  perAccount?: true;
}

interface Rule {
  method: string;
  url: string | RegExp;
  limit: Limit | false;
}

/** A page load makes a dozen calls at most, so only scripts reach the global limit. */
export const GLOBAL_LIMIT = { max: 600, timeWindow: MINUTE };

export const RULES: Rule[] = [
  { method: 'GET', url: '/health', limit: false },
  { method: 'POST', url: '/account/signin', limit: { max: 10, timeWindow: 10 * MINUTE } },
  // Each of these sends a mail.
  { method: 'POST', url: '/account/signup', limit: { max: 5, timeWindow: HOUR } },
  { method: 'POST', url: '/account/verify/resend', limit: { max: 5, timeWindow: HOUR } },
  { method: 'POST', url: '/account/reset/request', limit: { max: 5, timeWindow: HOUR } },
  {
    method: 'PUT',
    url: '/account/email',
    limit: { max: 5, timeWindow: HOUR, perAccount: true },
  },
  { method: 'POST', url: '/account/verify', limit: { max: 10, timeWindow: 10 * MINUTE } },
  {
    method: 'POST',
    url: '/account/email/confirm',
    limit: { max: 10, timeWindow: 10 * MINUTE },
  },
  { method: 'POST', url: '/account/reset', limit: { max: 10, timeWindow: 10 * MINUTE } },
  { method: 'POST', url: '/account/apps/token', limit: { max: 10, timeWindow: 10 * MINUTE } },
  {
    method: 'PUT',
    url: '/account/password',
    limit: { max: 10, timeWindow: 10 * MINUTE, perAccount: true },
  },
  {
    method: 'GET',
    url: /^\/account\/[a-z]+\/(start|callback)$/,
    limit: { max: 20, timeWindow: 10 * MINUTE },
  },
  {
    method: 'POST',
    url: '/account/players/:handle/code',
    limit: { max: 10, timeWindow: HOUR, perAccount: true },
  },
  // Each check asks chess.com, which limits Sparring as a whole; the page checks every 20 seconds.
  {
    method: 'POST',
    url: '/account/players/:handle/verify',
    limit: { max: 45, timeWindow: 10 * MINUTE, perAccount: true },
  },
  // Each save asks Anthropic whether the key works.
  {
    method: 'PUT',
    url: '/account/coach-key',
    limit: { max: 10, timeWindow: HOUR, perAccount: true },
  },
  // Each export reads every row the player has.
  {
    method: 'GET',
    url: /^\/players\/:handle\/export\.(pgn|json)$/,
    limit: { max: 10, timeWindow: 10 * MINUTE },
  },
  { method: 'POST', url: '/players/:handle/sync', limit: { max: 10, timeWindow: 10 * MINUTE } },
  // A chess.com name the server does not know yet is looked up there.
  { method: 'POST', url: '/players/:handle/link', limit: { max: 20, timeWindow: 10 * MINUTE } },
  // A scout fetches a year of games and may run the engine for an hour.
  { method: 'POST', url: '/scouts', limit: { max: 10, timeWindow: HOUR } },
  // Each camp turn runs two engine searches and a bot move.
  { method: 'POST', url: '/camp/turn', limit: { max: 30, timeWindow: MINUTE } },
  { method: 'POST', url: '/coach/ask', limit: { max: 20, timeWindow: MINUTE } },
  {
    method: 'POST',
    url: '/coach/proxy',
    limit: { max: 20, timeWindow: MINUTE, perAccount: true },
  },
  // The next sentence is asked for while one plays, so a page sends a few at a time.
  {
    method: 'POST',
    url: '/voice/speech',
    limit: { max: 60, timeWindow: MINUTE, perAccount: true },
  },
  { method: 'POST', url: '/games/:id/summary', limit: { max: 20, timeWindow: MINUTE } },
  { method: 'POST', url: '/games/:id/moves/:ply/comment', limit: { max: 20, timeWindow: MINUTE } },
  // Each call may ask the coach about every mistake of a game.
  {
    method: 'POST',
    url: '/games/:id/comments',
    limit: { max: 30, timeWindow: 10 * MINUTE, perAccount: true },
  },
];

const accountKey = (request: FastifyRequest) =>
  request.account ? `account:${request.account.id}` : request.ip;

export function ruleFor(method: string, url: string): Rule['limit'] | undefined {
  return RULES.find(
    (rule) =>
      rule.method === method &&
      (typeof rule.url === 'string' ? rule.url === url : rule.url.test(url)),
  )?.limit;
}

function routeConfig(limit: Limit): RateLimitOptions {
  const { perAccount, ...rest } = limit;
  // Late enough that the sessions hook has set the account.
  return perAccount ? { ...rest, hook: 'preHandler', keyGenerator: accountKey } : rest;
}

export type NewPlayer = 'chesscom' | 'sparring' | null;

const NEW_PLAYER_LIMITS: Record<Exclude<NewPlayer, null>, Limit> = {
  // Each new chess.com player is checked with chess.com and then imports its games.
  chesscom: { max: 10, timeWindow: HOUR },
  // Coach quotas are counted per player: fresh players would get fresh ones.
  sparring: { max: 30, timeWindow: HOUR },
};

export function newPlayerLimit(
  newPlayer: (request: FastifyRequest) => Promise<NewPlayer>,
): RateLimitOptions {
  const limitOf = (key: string) => {
    const kind = key.split(':')[0] as keyof typeof NEW_PLAYER_LIMITS;
    return NEW_PLAYER_LIMITS[kind] ?? GLOBAL_LIMIT;
  };
  return {
    // Late enough that the body is parsed.
    hook: 'preHandler',
    keyGenerator: async (request) => {
      const kind = await newPlayer(request);
      return `${kind ? `${kind}:` : ''}${normalizeIP(request.ip)}`;
    },
    max: (_request, key) => limitOf(key).max,
    timeWindow: (_request, key) => limitOf(key).timeWindow,
  };
}

/**
 * Registered before the routes: the rules are applied as each route is added. The counts stay in
 * memory, which holds while one API process serves every request.
 */
export async function registerRateLimits(app: FastifyInstance, prefix = '') {
  app.addHook('onRoute', (route) => {
    const methods = Array.isArray(route.method) ? route.method : [route.method];
    // The rules name routes as they are written, without the prefix they are mounted under.
    const url = route.url.startsWith(prefix) ? route.url.slice(prefix.length) : route.url;
    const limit = methods.map((method) => ruleFor(method, url)).find((l) => l !== undefined);
    if (limit === undefined || route.config?.rateLimit !== undefined) return;
    route.config = { ...route.config, rateLimit: limit === false ? false : routeConfig(limit) };
  });
  await app.register(rateLimit, {
    ...GLOBAL_LIMIT,
    errorResponseBuilder: (_request, context) => ({
      statusCode: 429,
      error: 'too many requests',
      retryAfter: context.after,
    }),
  });
}
