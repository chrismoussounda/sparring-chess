import { and, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { keyValues, sessionEpochs, sessions } from '../schema/store.js';

const live = (expiresAt: typeof keyValues.expiresAt) =>
  or(isNull(expiresAt), gt(expiresAt, sql`now()`));

export function sessionRepo(db: Db) {
  return {
    async get(sid: string) {
      const [row] = await db
        .select({ data: sessions.data })
        .from(sessions)
        .where(and(eq(sessions.sid, sid), gt(sessions.expiresAt, sql`now()`)));
      return row?.data ?? null;
    },

    async set(sid: string, data: unknown, expiresAt: Date) {
      await db
        .insert(sessions)
        .values({ sid, data, expiresAt })
        .onConflictDoUpdate({ target: sessions.sid, set: { data, expiresAt } });
    },

    /**
     * Saves only over the generation the request read, as @fastify/session's compareAndSet asks;
     * a session saved without one counts its id as its generation.
     */
    async compareAndSet(sid: string, expectedGeneration: string, data: unknown, expiresAt: Date) {
      const saved = await db
        .update(sessions)
        .set({ data, expiresAt })
        .where(
          and(
            eq(sessions.sid, sid),
            gt(sessions.expiresAt, sql`now()`),
            sql`coalesce(${sessions.data}->'__fastifySessionMetadata'->>'generation', ${sessions.sid}) = ${expectedGeneration}`,
          ),
        )
        .returning({ sid: sessions.sid });
      return saved.length > 0;
    },

    async destroy(sid: string) {
      await db.delete(sessions).where(eq(sessions.sid, sid));
    },

    async currentEpoch(accountId: string) {
      const [row] = await db
        .select({ epoch: sessionEpochs.epoch })
        .from(sessionEpochs)
        .where(eq(sessionEpochs.accountId, accountId));
      return row?.epoch ?? 0;
    },

    async bumpEpoch(accountId: string) {
      await db
        .insert(sessionEpochs)
        .values({ accountId, epoch: 1 })
        .onConflictDoUpdate({
          target: sessionEpochs.accountId,
          set: { epoch: sql`${sessionEpochs.epoch} + 1` },
        });
    },
  };
}

/** The key-value commands the coach's budget and cache use, with Redis's expiry rules. */
export function keyValueRepo(db: Db) {
  const expired = sql`${keyValues.expiresAt} is not null and ${keyValues.expiresAt} <= now()`;
  return {
    async get(key: string) {
      const [row] = await db
        .select({ value: keyValues.value })
        .from(keyValues)
        .where(and(eq(keyValues.key, key), live(keyValues.expiresAt)));
      return row?.value ?? null;
    },

    async set(key: string, value: string, _mode: 'EX', seconds: number) {
      const expiresAt = sql`now() + make_interval(secs => ${seconds})`;
      await db
        .insert(keyValues)
        .values({ key, value, expiresAt })
        .onConflictDoUpdate({ target: keyValues.key, set: { value, expiresAt } });
      return 'OK';
    },

    /** An expired entry counts from zero again and loses its expiry, as in Redis. */
    async incrby(key: string, by: number) {
      const [row] = await db
        .insert(keyValues)
        .values({ key, value: String(by) })
        .onConflictDoUpdate({
          target: keyValues.key,
          set: {
            value: sql`((case when ${expired} then 0 else ${keyValues.value}::bigint end) + ${by})::text`,
            expiresAt: sql`case when ${expired} then null else ${keyValues.expiresAt} end`,
          },
        })
        .returning({ value: keyValues.value });
      return Number(row!.value);
    },

    async expire(key: string, seconds: number) {
      const updated = await db
        .update(keyValues)
        .set({ expiresAt: sql`now() + make_interval(secs => ${seconds})` })
        .where(and(eq(keyValues.key, key), live(keyValues.expiresAt)))
        .returning({ key: keyValues.key });
      return updated.length;
    },
  };
}

export async function deleteExpired(db: Db) {
  await db.delete(sessions).where(lte(sessions.expiresAt, sql`now()`));
  await db.delete(keyValues).where(lte(keyValues.expiresAt, sql`now()`));
}
