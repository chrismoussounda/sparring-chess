import { eq, inArray, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { keyValues, sessions } from '../schema/store.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { accountRepo } from './accounts.js';
import { deleteExpired, keyValueRepo, sessionRepo } from './store.js';

const later = () => new Date(Date.now() + 60_000);
const meta = (generation: string) => ({ __fastifySessionMetadata: { generation } });

describe.skipIf(!testDatabaseUrl)('sessionRepo', () => {
  it('reads a session until it expires', () =>
    withRollback(async (db) => {
      const repo = sessionRepo(db);
      await repo.set('a', { n: 1 }, later());
      await repo.set('b', { n: 2 }, new Date(Date.now() - 1000));
      expect(await repo.get('a')).toEqual({ n: 1 });
      expect(await repo.get('b')).toBeNull();
      await repo.destroy('a');
      expect(await repo.get('a')).toBeNull();
    }));

  it('saves over the generation that was read only', () =>
    withRollback(async (db) => {
      const repo = sessionRepo(db);
      await repo.set('a', meta('g1'), later());
      expect(await repo.compareAndSet('a', 'g0', meta('g2'), later())).toBe(false);
      expect(await repo.compareAndSet('a', 'g1', meta('g2'), later())).toBe(true);
      expect(await repo.get('a')).toEqual(meta('g2'));
      expect(await repo.compareAndSet('gone', 'g1', meta('g2'), later())).toBe(false);
    }));

  it('takes the id as the generation of a session saved without one', () =>
    withRollback(async (db) => {
      const repo = sessionRepo(db);
      await repo.set('a', { n: 1 }, later());
      expect(await repo.compareAndSet('a', 'a', { n: 2 }, later())).toBe(true);
    }));

  it('counts epochs per account from zero', () =>
    withRollback(async (db) => {
      const repo = sessionRepo(db);
      const ann = (await accountRepo(db).createWithPassword('ann@example.com', 'hash'))!;
      expect(await repo.currentEpoch(ann.id)).toBe(0);
      await repo.bumpEpoch(ann.id);
      await repo.bumpEpoch(ann.id);
      expect(await repo.currentEpoch(ann.id)).toBe(2);
    }));

  it('bumps the epoch of a deleted account', () =>
    withRollback(async (db) => {
      const repo = sessionRepo(db);
      const accounts = accountRepo(db);
      const ann = (await accounts.createWithPassword('ann@example.com', 'hash'))!;
      await accounts.remove(ann.id);
      await repo.bumpEpoch(ann.id);
      expect(await repo.currentEpoch(ann.id)).toBe(1);
    }));
});

describe.skipIf(!testDatabaseUrl)('keyValueRepo', () => {
  it('keeps a value for its lifetime', () =>
    withRollback(async (db) => {
      const kv = keyValueRepo(db);
      await kv.set('k', 'v', 'EX', 60);
      expect(await kv.get('k')).toBe('v');
      await kv.set('k', 'old', 'EX', 60);
      await db.update(keyValues).set({ expiresAt: sql`now() - interval '1 second'` });
      expect(await kv.get('k')).toBeNull();
    }));

  it('counts up and down, from zero again once expired', () =>
    withRollback(async (db) => {
      const kv = keyValueRepo(db);
      expect(await kv.incrby('c', 2)).toBe(2);
      expect(await kv.incrby('c', -1)).toBe(1);
      expect(await kv.expire('c', 60)).toBe(1);
      await db.update(keyValues).set({ expiresAt: sql`now() - interval '1 second'` });
      expect(await kv.expire('c', 60)).toBe(0);
      expect(await kv.incrby('c', 5)).toBe(5);
      const [row] = await db.select().from(keyValues).where(eq(keyValues.key, 'c'));
      expect(row?.expiresAt).toBeNull();
    }));

  it('deletes what has expired', () =>
    withRollback(async (db) => {
      const kv = keyValueRepo(db);
      await kv.set('gone', 'v', 'EX', 60);
      await kv.incrby('kept', 1);
      await db
        .update(keyValues)
        .set({ expiresAt: sql`now() - interval '1 second'` })
        .where(sql`key = 'gone'`);
      await sessionRepo(db).set('old', {}, new Date(Date.now() - 1000));
      await deleteExpired(db);
      const left = await db
        .select()
        .from(keyValues)
        .where(inArray(keyValues.key, ['gone', 'kept']));
      expect(left.map((r) => r.key)).toEqual(['kept']);
      expect(await db.select().from(sessions)).toEqual([]);
    }));
});
