import type { RevengeTargetRow } from '@sparring/db';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { revengeRoutes, type RevengeDeps } from './routes.js';

const past = new Chess();
for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']) past.move(san);
const row: RevengeTargetRow = {
  mistakeId: '00000000-0000-4000-8000-000000000001',
  gameId: 'g1',
  ply: 6,
  fen: past.fen(),
  played: 'c6d4',
  best: 'g8f6',
  bestLine: ['g8f6'],
  drop: 12,
  missedMotifs: [],
  allowedMotifs: ['fork'],
  phase: 'opening',
  openingMoves: [],
  motifTags: [],
  familyId: 'f1',
  status: 'repeated',
  timesSeen: 3,
  timesFixed: 0,
  card: null,
  nextDueAt: new Date(Date.now() + 86_400_000),
  myColor: 'black',
  white: 'rival',
  black: 'bob',
  playedAt: new Date('2026-11-01T10:00:00Z'),
  pgn: '',
  timeControl: '600',
  winBefore: 50,
};

const pitfallOption = {
  kind: 'pitfall' as const,
  pitfallId: '00000000-0000-4000-8000-000000000002',
  share: 0.25,
  rating: 1200,
  color: 'black' as const,
  ply: 4,
  move: 'f6',
  fen: past.fen(),
  best: 'Nc6',
  allowed: [],
  missed: [],
  status: 'new' as const,
  met: 0,
};

async function setup(pitfalls: RevengeDeps['pitfalls'] = null) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-device'));
  const repo = {
    candidates: vi.fn(async () => [row, { ...row, mistakeId: 'm2', nextDueAt: null }]),
    statusCounts: vi.fn(async () => ({ new: 4, repeated: 2, improving: 1, fixed: 3 })),
  };
  const app = Fastify();
  await app.register(revengeRoutes, { repo, players, pitfalls });
  return { app, repo };
}

describe('revenge routes', () => {
  it('lists the status counts and the mistakes to meet again', async () => {
    const { app, repo } = await setup();
    const res = await app.inject({ url: '/players/bob/revenge' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.counts).toEqual({ new: 4, repeated: 2, improving: 1, fixed: 3 });
    expect(body.options[0]).toMatchObject({
      opponent: 'rival',
      color: 'black',
      move: 'Nd4',
      best: 'Nf6',
      goal: 'draw',
      status: 'repeated',
      timesSeen: 3,
      due: false,
    });
    expect(body.options[1].due).toBe(true);
    expect(body.pitfalls).toEqual({
      counts: { new: 0, repeated: 0, improving: 0, fixed: 0 },
      options: [],
      scanning: false,
    });
    expect(repo.candidates).toHaveBeenCalledWith(expect.any(String), 30);
  });

  it("adds the common mistakes at the player's level", async () => {
    const forPlayer = vi.fn(async () => ({
      options: [pitfallOption],
      counts: { new: 1, repeated: 0, improving: 0, fixed: 0 },
      scanning: true,
      aims: new Map(),
    }));
    const { app } = await setup({ finder: { forPlayer }, rating: async () => 1250 });
    const body = (await app.inject({ url: '/players/bob/revenge' })).json();
    expect(body.pitfalls).toEqual({
      counts: { new: 1, repeated: 0, improving: 0, fixed: 0 },
      options: [pitfallOption],
      scanning: true,
    });
    expect(forPlayer).toHaveBeenCalledWith(expect.any(String), 1250, { scan: false });
  });

  it("starts a scan only for the player's own device", async () => {
    const forPlayer = vi.fn(async () => ({
      options: [],
      counts: { new: 0, repeated: 0, improving: 0, fixed: 0 },
      scanning: true,
      aims: new Map(),
    }));
    const { app } = await setup({ finder: { forPlayer }, rating: async () => 1250 });
    await app.inject({
      url: '/players/bob/revenge',
      headers: { authorization: 'Bearer someone-else' },
    });
    expect(forPlayer).toHaveBeenLastCalledWith(expect.any(String), 1250, { scan: false });
    await app.inject({
      url: '/players/bob/revenge',
      headers: { authorization: 'Bearer bob-device' },
    });
    expect(forPlayer).toHaveBeenLastCalledWith(expect.any(String), 1250, { scan: true });
  });

  it('lists no pitfalls without a rating', async () => {
    const forPlayer = vi.fn();
    const { app } = await setup({ finder: { forPlayer }, rating: async () => null });
    const body = (await app.inject({ url: '/players/bob/revenge' })).json();
    expect(body.pitfalls.options).toEqual([]);
    expect(forPlayer).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/players/nobody/revenge' })).statusCode).toBe(404);
  });
});
