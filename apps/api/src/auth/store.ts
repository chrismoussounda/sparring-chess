import type { SessionStore } from '@fastify/session';
import type { SessionEpochs } from './sessions.js';
import type { Redis } from 'ioredis';

const PREFIX = 'session:';

// Saves only over the generation the request read, as @fastify/session's compareAndSet asks:
// a sign-out or regenerate in a parallel request is not undone by a late save.
const COMPARE_AND_SET = `
local stored = redis.call('GET', KEYS[1])
if not stored then return 0 end
local meta = cjson.decode(stored)['__fastifySessionMetadata']
local generation = (type(meta) == 'table' and meta.generation) or ARGV[3]
if generation ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'PX', ARGV[4])
return 1
`;

type Stored = Parameters<SessionStore['set']>[1];

function ttlOf(session: Stored, fallbackMs: number) {
  const expires = session.cookie?.expires ? new Date(session.cookie.expires).getTime() : NaN;
  return Number.isFinite(expires) ? Math.max(1, expires - Date.now()) : fallbackMs;
}

export function redisSessionStore(
  redis: Pick<Redis, 'get' | 'set' | 'del' | 'eval'>,
  fallbackTtlMs: number,
): SessionStore {
  const done = (promise: Promise<unknown>, callback: (err?: unknown) => void) =>
    void promise.then(() => callback(), callback);

  return {
    set(id, session, callback) {
      done(
        redis.set(PREFIX + id, JSON.stringify(session), 'PX', ttlOf(session, fallbackTtlMs)),
        callback,
      );
    },
    get(id, callback) {
      redis.get(PREFIX + id).then(
        (raw) => {
          let session: Stored | null;
          try {
            session = raw ? (JSON.parse(raw) as Stored) : null;
          } catch (err) {
            return callback(err, null);
          }
          callback(null, session);
        },
        (err: unknown) => callback(err, null),
      );
    },
    compareAndSet(id, expectedGeneration, session, callback) {
      const write = redis
        .eval(
          COMPARE_AND_SET,
          1,
          PREFIX + id,
          expectedGeneration,
          JSON.stringify(session),
          id,
          String(ttlOf(session, fallbackTtlMs)),
        )
        .then((saved) => {
          if (saved) return;
          throw Object.assign(new Error('The session does not exist or has changed'), {
            code: 'ENOENT',
          });
        });
      done(write, callback);
    },
    destroy(id, callback) {
      done(redis.del(PREFIX + id), callback);
    },
  };
}

const EPOCH_PREFIX = 'session-epoch:';

export function redisSessionEpochs(redis: Pick<Redis, 'get' | 'incr'>): SessionEpochs {
  return {
    current: async (accountId) => Number(await redis.get(EPOCH_PREFIX + accountId)) || 0,
    bump: async (accountId) => void (await redis.incr(EPOCH_PREFIX + accountId)),
  };
}
