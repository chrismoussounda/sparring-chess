import type { ProgressGameRow, ProgressRepo } from '@sparring/db';
import type { ProgressResponse } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { memoryPlayerRepo } from '../players/repo.js';
import { progressRoutes } from './routes.js';

const row = (over: Partial<ProgressGameRow> = {}): ProgressGameRow => ({
  id: 'g1',
  playedAt: new Date('2026-11-01T12:00:00Z'),
  source: 'chesscom',
  timeClass: 'rapid',
  outcome: 'win',
  rating: 1000,
  accuracy: 81.5,
  blunders: 0,
  ...over,
});

async function setup(options: { profile?: unknown; puzzle?: boolean } = {}) {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  const asked: { playerId: string; limit: number }[] = [];
  const repo: ProgressRepo = {
    async games(playerId, limit) {
      asked.push({ playerId, limit });
      return [row(), row({ id: 'g2', source: 'app', rating: null, blunders: null })];
    },
    puzzleRating: async () => (options.puzzle ? { rating: 1512.6, games: 40 } : null),
  };
  const app = Fastify();
  await app.register(progressRoutes, {
    repo,
    players,
    games: { profile: async () => options.profile ?? null },
  });
  return { app, bob, asked };
}

describe('GET /players/:username/progress', () => {
  it('returns the games, the profile parts and the puzzle rating', async () => {
    const openings = [{ name: 'Italian Game', eco: 'C50', color: 'white', games: 4 }];
    const timeTrouble = { mistakes: 3, share: 0.25 };
    const { app, bob, asked } = await setup({ profile: { openings, timeTrouble }, puzzle: true });
    const res = await app.inject({ url: '/players/bob/progress' });
    expect(res.statusCode).toBe(200);
    const body = res.json<ProgressResponse>();
    expect(asked).toEqual([{ playerId: bob.id, limit: 500 }]);
    expect(body.games).toEqual([
      { ...row(), playedAt: '2026-11-01T12:00:00.000Z' },
      {
        ...row({ id: 'g2', source: 'app', rating: null, blunders: null }),
        playedAt: '2026-11-01T12:00:00.000Z',
      },
    ]);
    expect(body).toMatchObject({
      openings,
      timeTrouble,
      puzzleRating: { rating: 1513, games: 40 },
    });
  });

  it('works before the profile and the first puzzle', async () => {
    const { app } = await setup();
    const body = (await app.inject({ url: '/players/bob/progress' })).json<ProgressResponse>();
    expect(body).toMatchObject({ openings: [], timeTrouble: null, puzzleRating: null });
  });

  it('answers 404 for an unknown or invalid player', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/players/nobody/progress' })).statusCode).toBe(404);
    expect((await app.inject({ url: '/players/a%20b/progress' })).statusCode).toBe(404);
  });
});
