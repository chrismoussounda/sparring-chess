import type { KeyCheck } from '@sparring/coach';
import type { ThinkingRepo } from '@sparring/db';
import Fastify, { type LightMyRequestResponse } from 'fastify';
import { memoryPlayerRepo } from '../players/repo.js';
import { playersRoutes } from '../players/routes.js';
import { registerRateLimits } from '../rateLimit.js';
import { thinkingRoutes } from '../thinking/routes.js';
import { chesscomClaimRoutes } from './chesscom.js';
import { coachKeyRoutes } from './coach-key-routes.js';
import type { Mail } from './mailer.js';
import { memoryAccountRepo, ownedTokens } from './memory.js';
import type { OAuthIdentity, OAuthProvider } from './oauth.js';
import { oauthRoutes } from './oauth-routes.js';
import { accountRoutes } from './routes.js';
import { SESSION_COOKIE, sessionsPlugin } from './sessions.js';

export const WEB = 'http://localhost:5173';

/** An app with accounts, players and one route that acts for the player (thinking). */
export const COACH_SECRET = Buffer.alloc(32, 7);

export async function setup({ rateLimits = false, coachKeys = true } = {}) {
  const players = memoryPlayerRepo();
  const accounts = memoryAccountRepo(players);
  const tokens = ownedTokens(players, accounts.owners);
  const mails: Mail[] = [];
  // Mails to these addresses fail, as when the mail service is down.
  const bounced = new Set<string>();
  const app = Fastify();
  if (rateLimits) await registerRateLimits(app);
  await app.register(sessionsPlugin, {
    secret: 'a-test-secret-that-is-long-enough-to-sign',
    secure: false,
    webOrigin: WEB,
    accounts,
  });
  await app.register(accountRoutes, {
    accounts,
    passwords: {
      hash: async (password) => `hash:${password}`,
      verify: async (hash, password) => hash === `hash:${password}`,
    },
    mail: async (mail) => {
      if (bounced.has(mail.to)) throw new Error('mail service down');
      mails.push(mail);
    },
    webOrigin: WEB,
    coachKeys,
    naturalVoice: false,
  });
  // The server's answer for each model; unknown models are accepted.
  const keyChecks = new Map<string, KeyCheck>();
  await app.register(coachKeyRoutes, {
    accounts,
    secret: coachKeys ? COACH_SECRET : null,
    check: async ({ model }) => keyChecks.get(model) ?? 'ok',
  });
  const locations = new Map<string, string | null | Error>();
  await app.register(chesscomClaimRoutes, {
    accounts,
    players: { ...players, ...tokens },
    async location(username) {
      const location = locations.get(username);
      if (location instanceof Error) throw location;
      return location;
    },
  });
  // The fake provider knows the identity behind each code; an unknown code fails the exchange.
  const identities = new Map<string, OAuthIdentity>();
  const provider: OAuthProvider = {
    name: 'lichess',
    authorizeUrl: ({ state, redirectUri }) =>
      `https://provider.test/auth?${new URLSearchParams({ state, redirect_uri: redirectUri })}`,
    async identity({ code }) {
      const identity = identities.get(code);
      if (!identity) throw new Error('bad code');
      return identity;
    },
  };
  await app.register(oauthRoutes, {
    accounts,
    providers: [provider],
    apiUrl: `${WEB}/api`,
    webOrigin: WEB,
  });
  await app.register(playersRoutes, {
    repo: { ...players, tokenOwner: tokens.tokenOwner },
    jobs: { sync: async () => {}, analyse: async () => {} },
    chesscomExists: async () => true,
    lichessExists: async () => true,
  });
  const scores: string[] = [];
  const thinking = {
    recentScores: async (playerId: string) => (scores.push(playerId), []),
  } as unknown as ThinkingRepo;
  await app.register(thinkingRoutes, { repo: thinking, players: { ...players, ...tokens } });
  return { app, players, accounts, mails, bounced, scores, locations, identities, keyChecks };
}

export type App = Awaited<ReturnType<typeof setup>>['app'];

export const cookieOf = (response: LightMyRequestResponse) =>
  response.cookies.find((c) => c.name === SESSION_COOKIE)?.value;

export const post = (app: App, url: string, payload: object, cookie?: string, headers = {}) =>
  app.inject({
    method: 'POST',
    url,
    payload,
    headers,
    ...(cookie && { cookies: { [SESSION_COOKIE]: cookie } }),
  });

export const tokenIn = (mail: Mail) =>
  new URL(mail.text.match(/https?:\/\/\S+/)![0]).searchParams.get('token')!;

export async function signUp(app: App, email = 'Ann@Example.com', password = 'correct horse') {
  const response = await post(app, '/account/signup', { email, password, language: 'fr' });
  return { response, cookie: cookieOf(response)! };
}
