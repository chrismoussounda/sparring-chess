import cookie from '@fastify/cookie';
import session, { type SessionStore } from '@fastify/session';
import type { AccountRepo } from '@sparring/db';
import type { FastifyPluginAsync, FastifyRequest } from 'fastify';

export interface SessionAccount {
  id: string;
  owns(playerId: string): Promise<boolean>;
  players(): Promise<{ id: string; handle: string }[]>;
}

declare module 'fastify' {
  interface FastifyRequest {
    account: SessionAccount | null;
  }
  interface FastifyInstance {
    sessionEpochs: SessionEpochs;
  }
  interface Session {
    accountId?: string;
    epoch?: number;
    /** When the account last proved itself here: a sign-in, or its own provider again. */
    signedInAt?: number;
    oauth?: PendingOAuth;
    /** The desktop app's own window, as opposed to another program on the computer. */
    window?: true;
  }
}

/** A counter per account: a session started under an older value is signed out. */
export interface SessionEpochs {
  current(accountId: string): Promise<number>;
  bump(accountId: string): Promise<void>;
}

export function memorySessionEpochs(): SessionEpochs {
  const epochs = new Map<string, number>();
  return {
    current: async (accountId) => epochs.get(accountId) ?? 0,
    bump: async (accountId) => void epochs.set(accountId, (epochs.get(accountId) ?? 0) + 1),
  };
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
  await request.session.regenerate(['window']);
  request.session.accountId = accountId;
  request.session.epoch = await request.server.sessionEpochs.current(accountId);
  request.session.signedInAt = Date.now();
}

/** Signs out; the desktop app's window stays its window, so it can connect an account again. */
export async function endSession(request: FastifyRequest) {
  if (request.session.window) await request.session.regenerate(['window']);
  else await request.session.destroy();
}

export const RECENT_SIGN_IN_MS = 10 * 60_000;

/** A stolen session alone must not be enough to take over an account that has no password. */
export const signedInRecently = (request: FastifyRequest) =>
  Date.now() - (request.session.signedInAt ?? 0) < RECENT_SIGN_IN_MS;

export async function restartSessions(request: FastifyRequest, accountId: string) {
  await request.server.sessionEpochs.bump(accountId);
  await startSession(request, accountId);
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
  epochs?: SessionEpochs;
  accounts: Pick<AccountRepo, 'owns' | 'players'>;
  /** On the desktop app: the online accounts its window acts for, the main one first. */
  windowAccounts?: () => string[];
}

export const accountOf = (
  accounts: Pick<AccountRepo, 'owns' | 'players'>,
  id: string,
): SessionAccount => ({
  id,
  owns: (playerId) => accounts.owns(id, playerId),
  players: () => accounts.players(id),
});

const accountsOf = (
  accounts: Pick<AccountRepo, 'owns' | 'players'>,
  ids: [string, ...string[]],
): SessionAccount => ({
  id: ids[0],
  owns: async (playerId) =>
    (await Promise.all(ids.map((id) => accounts.owns(id, playerId)))).includes(true),
  players: async () => (await Promise.all(ids.map((id) => accounts.players(id)))).flat(),
});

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
  const epochs = options.epochs ?? memorySessionEpochs();
  app.decorate('sessionEpochs', epochs);
  app.decorateRequest('account', null);
  // SameSite=Lax already keeps the cookie off cross-site posts; the origin check is the CSRF
  // guard for browsers that ignore it, and keeps a cross-site socket from acting as the account.
  app.addHook('onRequest', async (request, reply) => {
    const [online, ...others] = request.session.window ? (options.windowAccounts?.() ?? []) : [];
    const id = online ?? request.session.accountId;
    if (!id) return;
    if (!online && (request.session.epoch ?? 0) !== (await epochs.current(id))) {
      await endSession(request);
      return;
    }
    if (foreign(request, options.webOrigin)) {
      if (!SAFE_METHODS.has(request.method)) {
        return reply.code(403).send({ error: 'cross-site request' });
      }
      return;
    }
    request.account = accountsOf(accounts, [id, ...others]);
  });
};

// Not encapsulated: every route sees the session and the account.
export const sessionsPlugin = Object.assign(plugin, {
  [Symbol.for('skip-override')]: true,
});
