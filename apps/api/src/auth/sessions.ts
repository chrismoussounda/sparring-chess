import cookie from '@fastify/cookie';
import session, { type SessionStore } from '@fastify/session';
import type { AccountRepo } from '@sparring/db';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

/** The signed-in account, set by the sessions plugin. */
export interface SessionAccount {
  id: string;
  owns(playerId: string): Promise<boolean>;
  players(): Promise<{ id: string; chesscomUsername: string }[]>;
}

declare module 'fastify' {
  interface FastifyRequest {
    account: SessionAccount | null;
  }
  interface Session {
    accountId?: string;
    oauth?: PendingOAuth;
  }
}

export interface PendingOAuth {
  provider: string;
  state: string;
  verifier: string;
  nonce: string;
  /** Set when a signed-in account links the provider instead of signing in. */
  accountId: string | null;
  expiresAt: number;
}

// A new session id on every sign-in, so an id planted before it is worth nothing.
export async function startSession(request: FastifyRequest, accountId: string) {
  await request.session.regenerate();
  request.session.accountId = accountId;
}

export const SESSION_COOKIE = 'sparring.sid';
export const SESSION_TTL_MS = 30 * 86_400_000;

export interface SessionsOptions {
  secret: string;
  /** False only for plain-HTTP development. */
  secure: boolean;
  webOrigin: string;
  /** Defaults to memory, for tests. */
  store?: SessionStore;
  accounts: Pick<AccountRepo, 'owns' | 'players'>;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function foreign(request: FastifyRequest, webOrigin: string) {
  const origin = request.headers.origin;
  return (
    (origin !== undefined && origin !== webOrigin) ||
    request.headers['sec-fetch-site'] === 'cross-site'
  );
}

const plugin: FastifyPluginAsync<SessionsOptions> = async (app, options) => {
  const { accounts } = options;
  await app.register(cookie);
  await app.register(session, {
    secret: options.secret,
    cookieName: SESSION_COOKIE,
    saveUninitialized: false,
    rolling: false,
    ...(options.store && { store: options.store }),
    cookie: {
      path: '/',
      httpOnly: true,
      secure: options.secure,
      sameSite: 'lax',
      maxAge: SESSION_TTL_MS,
    },
  });
  app.decorateRequest('account', null);
  // SameSite=Lax already keeps the cookie off cross-site posts; the origin check is the CSRF
  // guard for browsers that ignore it, and keeps a cross-site socket from acting as the account.
  app.addHook('onRequest', async (request, reply) => {
    const id = request.session.accountId;
    if (!id) return;
    if (foreign(request, options.webOrigin)) {
      if (!SAFE_METHODS.has(request.method)) {
        return reply.code(403).send({ error: 'cross-site request' });
      }
      return;
    }
    request.account = {
      id,
      owns: (playerId) => accounts.owns(id, playerId),
      players: () => accounts.players(id),
    };
  });
};

// Not encapsulated: every route sees the session and the account.
export const sessionsPlugin = Object.assign(plugin, {
  [Symbol.for('skip-override')]: true,
});
