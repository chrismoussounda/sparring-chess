import {
  ONLINE_CORE_SKILLS,
  SKILLS,
  type BadgesResponse,
  type ReadinessResponse,
  type SkillsResponse,
} from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { memoryPlayerRepo } from '../players/repo.js';
import { skillsRoutes } from './routes.js';

async function setup() {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  const cat = await players.createChesscom('cat');
  const app = Fastify();
  await app.register(skillsRoutes, {
    players,
    repo: {
      levels: async (playerId) =>
        playerId === cat.id
          ? [...ONLINE_CORE_SKILLS, 'retired'].map((skill) => ({ skill, level: 3 }))
          : playerId === bob.id
            ? [
                { skill: 'forks', level: 2 },
                { skill: 'retired', level: 3 },
              ]
            : [],
      badges: async (playerId) =>
        playerId === bob.id
          ? [{ key: 'skill:pieces', earnedAt: new Date('2026-12-01T10:00:00Z') }]
          : [],
      playRating: async (playerId) => ({
        play:
          playerId === bob.id
            ? { rating: 812.4, deviation: 180.6, volatility: 0.06, games: 3 }
            : playerId === cat.id
              ? { rating: 950, deviation: 115, volatility: 0.06, games: 9 }
              : null,
        puzzle: null,
      }),
    },
  });
  await players.createChesscom('ann');
  return app;
}

describe('skills routes', () => {
  it('lists every skill in map order with its saved level', async () => {
    const app = await setup();
    const res = await app.inject({ url: '/players/bob/skills' });
    expect(res.statusCode).toBe(200);
    const { skills } = res.json<SkillsResponse>();
    expect(skills.map((s) => s.key)).toEqual(SKILLS.map((s) => s.key));
    expect(skills.find((s) => s.key === 'forks')).toEqual({
      key: 'forks',
      group: 'tactics',
      level: 2,
    });
    expect(skills.find((s) => s.key === 'pieces')!.level).toBe(0);
  });

  it('gives the estimated rating once a game counted, null before', async () => {
    const app = await setup();
    const bob = await app.inject({ url: '/players/bob/skills' });
    expect(bob.json<SkillsResponse>().estimate).toEqual({ rating: 812, deviation: 181, games: 3 });
    const ann = await app.inject({ url: '/players/ann/skills' });
    expect(ann.json<SkillsResponse>().estimate).toBeNull();
  });

  it('lists the badges', async () => {
    const app = await setup();
    const res = await app.inject({ url: '/players/bob/badges' });
    expect(res.json<BadgesResponse>()).toEqual({
      badges: [{ key: 'skill:pieces', earnedAt: '2026-12-01T10:00:00.000Z' }],
    });
  });

  it('tells whether the player is ready for online games', async () => {
    const app = await setup();
    const bob = await app.inject({ url: '/players/bob/readiness' });
    expect(bob.json<ReadinessResponse>()).toEqual({
      ready: false,
      missing: ['pieces', 'checkmate', 'mate-patterns', 'hanging', 'forks', 'endgames'],
      solid: 0,
      total: 6,
      stable: false,
      games: 3,
    });
    const cat = await app.inject({ url: '/players/cat/readiness' });
    expect(cat.json<ReadinessResponse>()).toMatchObject({ ready: true, missing: [], solid: 6 });
    const ann = await app.inject({ url: '/players/ann/readiness' });
    expect(ann.json<ReadinessResponse>()).toMatchObject({ ready: false, games: 0 });
  });

  it('answers 404 for an unknown player', async () => {
    const app = await setup();
    for (const url of [
      '/players/nobody/skills',
      '/players/nobody/badges',
      '/players/nobody/readiness',
      '/players/A%20B/skills',
    ]) {
      expect((await app.inject({ url })).statusCode).toBe(404);
    }
  });
});
