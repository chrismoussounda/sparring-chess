import type { RevengeTargetRow } from '@sparring/db';
import { Chess } from 'chess.js';
import Fastify from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { memoryPlayerRepo } from '../players/repo.js';
import { revengeRoutes } from './routes.js';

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
};

async function setup() {
  const players = memoryPlayerRepo();
  await players.create('bob');
  const repo = {
    candidates: vi.fn(async () => [row, { ...row, mistakeId: 'm2', nextDueAt: null }]),
    statusCounts: vi.fn(async () => ({ new: 4, repeated: 2, improving: 1, fixed: 3 })),
  };
  const app = Fastify();
  await app.register(revengeRoutes, { repo, players });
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
      status: 'repeated',
      timesSeen: 3,
      due: false,
    });
    expect(body.options[1].due).toBe(true);
    expect(repo.candidates).toHaveBeenCalledWith(expect.any(String), 30);
  });

  it('answers 404 for an unknown player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/players/nobody/revenge' })).statusCode).toBe(404);
  });
});
