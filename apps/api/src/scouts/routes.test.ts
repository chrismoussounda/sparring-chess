import type { ScoutRow } from '@sparring/db';
import type { ScoutReport } from '@sparring/shared';
import Fastify from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { scoutsRoutes, type ScoutsDeps } from './routes.js';

const report: ScoutReport = {
  version: 1,
  openings: [],
  items: [{ kind: 'blunders', perGame: 1.8, games: 50 }],
};

const row = (over: Partial<ScoutRow> = {}): ScoutRow => ({
  id: '00000000-0000-4000-8000-0000000000a1',
  source: 'chesscom',
  username: 'rival',
  displayName: 'Rival',
  depth: 'quick',
  status: 'ready',
  error: null,
  ratings: { rapid: 948 },
  games: 300,
  style: null,
  report,
  requestedAt: new Date(),
  builtAt: new Date('2026-12-01T10:00:00Z'),
  ...over,
});

async function setup(current: ScoutRow | null) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-device'));
  const store = {
    request: vi.fn<ScoutsDeps['store']['request']>(async (_s, _u, depth, decide) => {
      const action = decide(current);
      return { scout: row({ depth, status: action ? 'queued' : 'ready' }), action };
    }),
    scout: vi.fn(async (id: string) => (current?.id === id ? current : null)),
    record: vi.fn(async () => ({ wins: 2, draws: 0, losses: 1 })),
  };
  const jobs = { scout: vi.fn(async () => {}) };
  const app = Fastify();
  await app.register(scoutsRoutes, { store, players, jobs });
  return { app, store, jobs, bob };
}

const auth = { authorization: 'Bearer bob-device' };

describe('scout routes', () => {
  // The route checks freshness against the clock: keep the fixed builtAt fresh.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-02T10:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('starts a scout for a known device and queues the fetch', async () => {
    const { app, store, jobs } = await setup(null);
    const response = await app.inject({
      method: 'POST',
      url: '/scouts',
      headers: auth,
      payload: { source: 'chesscom', username: ' Rival ', depth: 'standard' },
    });
    expect(response.statusCode).toBe(202);
    expect(store.request).toHaveBeenCalledWith(
      'chesscom',
      'rival',
      'standard',
      expect.any(Function),
    );
    expect(jobs.scout).toHaveBeenCalledWith(row().id, 'fetch');
    expect(response.json()).toMatchObject({ status: 'queued', depth: 'standard' });
  });

  it('runs nothing again for a fresh scout', async () => {
    const { app, jobs } = await setup(row());
    const response = await app.inject({
      method: 'POST',
      url: '/scouts',
      headers: auth,
      payload: { source: 'chesscom', username: 'rival', depth: 'quick' },
    });
    expect(response.statusCode).toBe(200);
    expect(jobs.scout).not.toHaveBeenCalled();
  });

  it('refuses a scout without a device token or with a bad name', async () => {
    const { app, store } = await setup(null);
    const payload = { source: 'chesscom', username: 'rival', depth: 'quick' };
    expect((await app.inject({ method: 'POST', url: '/scouts', payload })).statusCode).toBe(401);
    const bad = await app.inject({
      method: 'POST',
      url: '/scouts',
      headers: auth,
      payload: { ...payload, username: 'not a name' },
    });
    expect(bad.statusCode).toBe(400);
    expect(store.request).not.toHaveBeenCalled();
  });

  it("adds the viewer's own record to the report", async () => {
    const { app, store, bob } = await setup(row());
    const url = `/scouts/${row().id}`;
    const anonymous = await app.inject({ url });
    expect(anonymous.json().report.items).toEqual(report.items);
    const own = await app.inject({ url, headers: auth });
    expect(own.json()).toMatchObject({
      username: 'rival',
      builtAt: '2026-12-01T10:00:00.000Z',
      report: { items: [{ kind: 'record', wins: 2, draws: 0, losses: 1 }, ...report.items] },
    });
    expect(store.record).toHaveBeenCalledWith(bob.id, 'chesscom', 'rival');
  });

  it('answers 404 for an unknown scout', async () => {
    const { app } = await setup(null);
    expect((await app.inject({ url: `/scouts/${row().id}` })).statusCode).toBe(404);
    expect((await app.inject({ url: '/scouts/nope' })).statusCode).toBe(404);
  });
});
