import type { SessionStore } from '@fastify/session';
import type { sessionRepo } from '@sparring/db';
import type { SessionEpochs } from './sessions.js';

type Stored = Parameters<SessionStore['set']>[1];
type SessionRepo = ReturnType<typeof sessionRepo>;

function expiryOf(session: Stored, fallbackMs: number) {
  const expires = session.cookie?.expires ? new Date(session.cookie.expires).getTime() : NaN;
  return new Date(Number.isFinite(expires) ? expires : Date.now() + fallbackMs);
}

// @fastify/session reads back what JSON keeps: no undefined fields, dates as text.
const plain = (session: Stored) => JSON.parse(JSON.stringify(session)) as unknown;

export function pgSessionStore(
  repo: Pick<SessionRepo, 'get' | 'set' | 'compareAndSet' | 'destroy'>,
  fallbackTtlMs: number,
): SessionStore {
  const done = (promise: Promise<unknown>, callback: (err?: unknown) => void) =>
    void promise.then(() => callback(), callback);

  return {
    set(id, session, callback) {
      done(repo.set(id, plain(session), expiryOf(session, fallbackTtlMs)), callback);
    },
    get(id, callback) {
      repo.get(id).then(
        (session) => callback(null, (session as Stored | null) ?? null),
        (err: unknown) => callback(err, null),
      );
    },
    compareAndSet(id, expectedGeneration, session, callback) {
      const write = repo
        .compareAndSet(id, expectedGeneration, plain(session), expiryOf(session, fallbackTtlMs))
        .then((saved) => {
          if (saved) return;
          throw Object.assign(new Error('The session does not exist or has changed'), {
            code: 'ENOENT',
          });
        });
      done(write, callback);
    },
    destroy(id, callback) {
      done(repo.destroy(id), callback);
    },
  };
}

export function pgSessionEpochs(
  repo: Pick<SessionRepo, 'currentEpoch' | 'bumpEpoch'>,
): SessionEpochs {
  return {
    current: (accountId) => repo.currentEpoch(accountId),
    bump: (accountId) => repo.bumpEpoch(accountId),
  };
}
