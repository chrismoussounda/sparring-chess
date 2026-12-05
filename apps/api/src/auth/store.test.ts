import type { Session } from 'fastify';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { redisSessionEpochs, redisSessionStore } from './store.js';

const url = process.env.REDIS_URL;

describe('redisSessionStore reading a damaged session', () => {
  it('answers with the error instead of never answering', async () => {
    const redis = { get: async () => '{not json' } as unknown as Redis;
    const store = redisSessionStore(redis, 60_000);
    const answer = new Promise((resolve) => store.get('broken', (err) => resolve(err)));
    const silence = new Promise((resolve) => setTimeout(() => resolve('no answer'), 200));
    expect(await Promise.race([answer, silence])).toBeInstanceOf(SyntaxError);
  });
});

describe.skipIf(!url)('redisSessionStore', () => {
  const redis = new Redis(url!, { lazyConnect: true });
  const store = redisSessionStore(redis, 60_000);
  const id = `test-${process.pid}-${Date.now()}`;
  afterAll(async () => {
    await redis.del(`session:${id}`);
    redis.disconnect();
  });

  const call = <T>(fn: (done: (err?: unknown, value?: T) => void) => void) =>
    new Promise<T>((resolve, reject) => fn((err, value) => (err ? reject(err) : resolve(value!))));
  const stored = (generation: string, accountId: string) =>
    ({ accountId, __fastifySessionMetadata: { generation } }) as unknown as Session;

  it('keeps a session until it expires and forgets it once destroyed', async () => {
    await call((done) => store.set(id, stored(id, 'a1'), done));
    expect(await call((done) => store.get(id, done))).toMatchObject({ accountId: 'a1' });
    const ttl = await redis.pttl(`session:${id}`);
    expect(ttl).toBeGreaterThan(50_000);
    expect(ttl).toBeLessThanOrEqual(60_000);
    await call((done) => store.destroy(id, done));
    expect(await call((done) => store.get(id, done))).toBeNull();
  });

  it('saves over the generation it read, never over a newer one or a destroyed session', async () => {
    await call((done) => store.set(id, stored('g1', 'a1'), done));
    await call((done) => store.compareAndSet(id, 'g1', stored('g2', 'a2'), done));
    expect(await call((done) => store.get(id, done))).toMatchObject({ accountId: 'a2' });
    await expect(
      call((done) => store.compareAndSet(id, 'g1', stored('g3', 'a3'), done)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await call((done) => store.destroy(id, done));
    await expect(
      call((done) => store.compareAndSet(id, 'g2', stored('g3', 'a3'), done)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('uses the cookie expiry for the time to live', async () => {
    const expires = new Date(Date.now() + 5_000);
    const session = { ...stored(id, 'a1'), cookie: { expires } } as unknown as Session;
    await call((done) => store.set(id, session, done));
    expect(await redis.pttl(`session:${id}`)).toBeLessThanOrEqual(5_000);
  });

  it('counts session epochs per account from zero', async () => {
    const epochs = redisSessionEpochs(redis);
    const account = `epoch-test-${Date.now()}`;
    expect(await epochs.current(account)).toBe(0);
    await epochs.bump(account);
    await epochs.bump(account);
    expect(await epochs.current(account)).toBe(2);
    await redis.del(`session-epoch:${account}`);
  });
});
