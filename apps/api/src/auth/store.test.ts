import type { Session } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { pgSessionEpochs, pgSessionStore } from './store.js';

const call = <T>(fn: (done: (err?: unknown, value?: T) => void) => void) =>
  new Promise<T>((resolve, reject) => fn((err, value) => (err ? reject(err) : resolve(value!))));
const stored = (generation: string, accountId: string) =>
  ({ accountId, __fastifySessionMetadata: { generation } }) as unknown as Session;

function fakeRepo() {
  const rows = new Map<string, { data: unknown; expiresAt: Date }>();
  return {
    rows,
    get: vi.fn(async (sid: string) => rows.get(sid)?.data ?? null),
    set: vi.fn(async (sid: string, data: unknown, expiresAt: Date) => {
      rows.set(sid, { data, expiresAt });
    }),
    compareAndSet: vi.fn(
      async (sid: string, generation: string, data: unknown, expiresAt: Date) => {
        const row = rows.get(sid);
        const meta = (
          row?.data as { __fastifySessionMetadata?: { generation?: string } } | undefined
        )?.__fastifySessionMetadata;
        if (!row || (meta?.generation ?? sid) !== generation) return false;
        rows.set(sid, { data, expiresAt });
        return true;
      },
    ),
    destroy: vi.fn(async (sid: string) => void rows.delete(sid)),
  };
}

describe('pgSessionStore', () => {
  it('keeps a session for the fallback time and forgets it once destroyed', async () => {
    const repo = fakeRepo();
    const store = pgSessionStore(repo, 60_000);
    await call((done) => store.set('s1', stored('s1', 'a1'), done));
    expect(await call((done) => store.get('s1', done))).toMatchObject({ accountId: 'a1' });
    const ttl = repo.rows.get('s1')!.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(50_000);
    expect(ttl).toBeLessThanOrEqual(60_000);
    await call((done) => store.destroy('s1', done));
    expect(await call((done) => store.get('s1', done))).toBeNull();
  });

  it('stores what JSON keeps: no undefined fields, dates as text', async () => {
    const repo = fakeRepo();
    const store = pgSessionStore(repo, 60_000);
    const expires = new Date(Date.now() + 5_000);
    const session = {
      accountId: 'a1',
      oauth: undefined,
      cookie: { expires },
    } as unknown as Session;
    await call((done) => store.set('s1', session, done));
    expect(repo.rows.get('s1')!.data).toEqual({
      accountId: 'a1',
      cookie: { expires: expires.toISOString() },
    });
    expect(repo.rows.get('s1')!.expiresAt).toEqual(expires);
  });

  it('saves over the generation it read, never over a newer one or a destroyed session', async () => {
    const store = pgSessionStore(fakeRepo(), 60_000);
    await call((done) => store.set('s1', stored('g1', 'a1'), done));
    await call((done) => store.compareAndSet('s1', 'g1', stored('g2', 'a2'), done));
    expect(await call((done) => store.get('s1', done))).toMatchObject({ accountId: 'a2' });
    await expect(
      call((done) => store.compareAndSet('s1', 'g1', stored('g3', 'a3'), done)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
    await call((done) => store.destroy('s1', done));
    await expect(
      call((done) => store.compareAndSet('s1', 'g2', stored('g3', 'a3'), done)),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('answers a failed read with the error instead of never answering', async () => {
    const repo = fakeRepo();
    repo.get.mockRejectedValue(new Error('database down'));
    const store = pgSessionStore(repo, 60_000);
    await expect(call((done) => store.get('s1', done))).rejects.toThrow('database down');
  });
});

describe('pgSessionEpochs', () => {
  it('reads and bumps the account counter', async () => {
    let epoch = 0;
    const epochs = pgSessionEpochs({
      currentEpoch: async () => epoch,
      bumpEpoch: async () => void epoch++,
    });
    await epochs.bump('a1');
    await epochs.bump('a1');
    expect(await epochs.current('a1')).toBe(2);
  });
});
