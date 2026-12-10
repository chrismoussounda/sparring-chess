import type { GoalRepo, GoalRow, RatingRow } from '@sparring/db';
import type { GoalsResponse, GoalView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { goalRoutes } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };
const MISSING = '00000000-0000-4000-8000-0000000000ff';

function memoryGoals() {
  const rows: (GoalRow & { playerId: string })[] = [];
  const data = {
    ratings: [] as RatingRow[],
    clean: [] as Date[],
    accuracies: [] as { at: Date; accuracy: number }[],
    solved: [] as Date[],
    families: { fixed: 0, open: 0 },
    games: [] as Date[],
    themeSolved: [] as { theme: string; at: Date }[],
    lessons: [] as Date[],
    adaptive: null as number | null,
  };
  let next = 1;
  const repo: GoalRepo = {
    list: async (playerId, since) =>
      rows.filter((g) => g.playerId === playerId && (!g.achievedAt || g.achievedAt >= since)),
    async create(playerId, goal) {
      if (rows.some((g) => g.playerId === playerId && g.kind === goal.kind && !g.achievedAt)) {
        return null;
      }
      const id = `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
      const row = { id, playerId, ...goal, createdAt: clock.now, achievedAt: null };
      rows.push(row);
      return row;
    },
    async remove(playerId, id) {
      const i = rows.findIndex((g) => g.id === id && g.playerId === playerId);
      if (i < 0) return false;
      rows.splice(i, 1);
      return true;
    },
    async achieve(id, at) {
      const row = rows.find((g) => g.id === id);
      if (row && !row.achievedAt) row.achievedAt = at;
    },
    ratings: async () => data.ratings,
    cleanGames: async (_, since) => data.clean.filter((at) => at >= since).length,
    accuracies: async (_, since, limit) =>
      data.accuracies
        .filter((a) => a.at >= since)
        .sort((a, b) => b.at.getTime() - a.at.getTime())
        .slice(0, limit)
        .map((a) => a.accuracy),
    puzzlesSolved: async (_, since) => data.solved.filter((at) => at >= since).length,
    families: async () => data.families,
    gamesPlayed: async (_, since) => data.games.filter((at) => at >= since).length,
    themePuzzles: async (_, theme, since) =>
      data.themeSolved.filter((p) => p.theme === theme && p.at >= since).length,
    lessonsPassed: async (_, since) => data.lessons.filter((at) => at >= since).length,
    adaptiveRating: async () => data.adaptive,
  };
  const clock = { now: new Date('2026-12-03T12:00:00Z') };
  return { repo, rows, data, clock };
}

async function setup() {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const goals = memoryGoals();
  let profile: unknown = null;
  const app = Fastify();
  await app.register(goalRoutes, {
    repo: goals.repo,
    players,
    training: { settings: async () => ({ timeZone: 'Europe/Paris', streakRule: 'any' }) },
    games: { profile: async () => profile },
    now: () => goals.clock.now,
  });
  const list = async () => {
    const res = await app.inject({ url: '/goals', headers: auth });
    expect(res.statusCode).toBe(200);
    return res.json<GoalsResponse>();
  };
  const create = (payload: object) =>
    app.inject({ method: 'POST', url: '/goals', headers: auth, payload });
  const makeNew = () => players.setLevel(bob.id, 'new');
  return {
    app,
    list,
    create,
    makeNew,
    ...goals,
    setProfile: (p: unknown) => void (profile = p),
  };
}

describe('goal routes', () => {
  it('needs a device token and a valid goal', async () => {
    const { app, create } = await setup();
    expect((await app.inject({ url: '/goals' })).statusCode).toBe(401);
    expect((await create({ kind: 'rating', target: 1500 })).statusCode).toBe(400);
    expect((await create({ kind: 'nope', target: 3 })).statusCode).toBe(400);
  });

  it('starts a rating goal from the current rating of that time class', async () => {
    const { create, data } = await setup();
    data.ratings = [
      { timeClass: 'blitz', source: 'lichess', rating: 1700, playedAt: new Date() },
      { timeClass: 'rapid', source: 'chesscom', rating: 1432, playedAt: new Date() },
    ];
    const res = await create({ kind: 'rating', target: 1500, timeClass: 'rapid' });
    expect(res.statusCode).toBe(201);
    expect(res.json<GoalView>()).toMatchObject({
      kind: 'rating',
      timeClass: 'rapid',
      start: 1432,
      current: 1432,
      achievedAt: null,
    });
  });

  it('reads rating from the same source it started on', async () => {
    const { create, list, data } = await setup();
    data.ratings = [{ timeClass: 'rapid', source: 'chesscom', rating: 1432, playedAt: new Date() }];
    await create({ kind: 'rating', target: 1500, timeClass: 'rapid' });
    data.ratings = [
      { timeClass: 'rapid', source: 'lichess', rating: 1900, playedAt: new Date() },
      { timeClass: 'rapid', source: 'chesscom', rating: 1460, playedAt: new Date() },
    ];
    expect((await list()).goals[0]).toMatchObject({ current: 1460, achievedAt: null });
  });

  it('marks a goal reached once and keeps showing it for two weeks', async () => {
    const { create, list, data, clock } = await setup();
    await create({ kind: 'clean-games', target: 2 });
    data.clean.push(new Date('2026-12-01T10:00Z'), new Date('2026-12-03T13:00Z'));
    expect((await list()).goals[0]).toMatchObject({ current: 1, achievedAt: null });
    clock.now = new Date('2026-12-03T14:00Z');
    data.clean.push(new Date('2026-12-03T13:30Z'));
    const reached = (await list()).goals[0]!;
    expect(reached).toMatchObject({ current: 2, achievedAt: '2026-12-03T14:00:00.000Z' });
    clock.now = new Date('2026-12-10T14:00Z');
    expect((await list()).goals[0]?.achievedAt).toBe('2026-12-03T14:00:00.000Z');
    clock.now = new Date('2026-12-18T14:00Z');
    expect((await list()).goals).toEqual([]);
  });

  it('counts puzzles from Monday in the player’s time zone', async () => {
    const { create, list, data, clock } = await setup();
    clock.now = new Date('2026-12-09T12:00Z');
    await create({ kind: 'puzzles-week', target: 3 });
    data.solved.push(
      new Date('2026-12-06T22:30Z'),
      new Date('2026-12-06T23:30Z'),
      new Date('2026-12-08T08:00Z'),
    );
    expect((await list()).goals[0]).toMatchObject({ current: 2, achievedAt: null });
  });

  it('averages accuracy over games since the goal was set', async () => {
    const { create, list, data, clock } = await setup();
    data.accuracies.push({ at: new Date('2026-12-01T10:00Z'), accuracy: 99 });
    await create({ kind: 'accuracy', target: 80 });
    for (let i = 0; i < 5; i++) {
      data.accuracies.push({
        at: new Date(clock.now.getTime() + (i + 1) * 3_600_000),
        accuracy: 70 + i,
      });
    }
    expect((await list()).goals[0]?.current).toBe(72);
  });

  it('counts families fixed since the goal was set', async () => {
    const { create, list, data } = await setup();
    data.families = { fixed: 4, open: 10 };
    const res = await create({ kind: 'fix-mistakes', target: 2 });
    expect(res.json<GoalView>()).toMatchObject({ start: 4, current: 0 });
    data.families = { fixed: 6, open: 8 };
    expect((await list()).goals[0]).toMatchObject({ current: 2 });
    expect((await list()).goals[0]?.achievedAt).not.toBeNull();
  });

  it('allows one goal per kind and three at a time', async () => {
    const { create } = await setup();
    expect((await create({ kind: 'clean-games', target: 3 })).statusCode).toBe(201);
    expect((await create({ kind: 'clean-games', target: 5 })).statusCode).toBe(409);
    expect((await create({ kind: 'puzzles-week', target: 30 })).statusCode).toBe(201);
    expect((await create({ kind: 'accuracy', target: 80 })).statusCode).toBe(201);
    expect((await create({ kind: 'fix-mistakes', target: 3 })).statusCode).toBe(409);
  });

  it('sets one goal when the same kind is sent twice at once', async () => {
    const { create, list } = await setup();
    const codes = await Promise.all([
      create({ kind: 'puzzles-week', target: 30 }),
      create({ kind: 'puzzles-week', target: 30 }),
    ]);
    expect(codes.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    expect((await list()).goals).toHaveLength(1);
  });

  it('suggests goals for the kinds left while fewer than three are set', async () => {
    const { create, list, data, clock, setProfile } = await setup();
    setProfile({
      accuracy: 70,
      perGame: { mistakes: 1, blunders: 0.5, missedWins: 0, notes: 0 },
      timeClasses: [{ timeClass: 'rapid', games: 10 }],
    });
    data.ratings = [{ timeClass: 'rapid', source: 'chesscom', rating: 1432, playedAt: new Date() }];
    data.families = { fixed: 0, open: 3 };
    data.solved.push(...Array<Date>(30).fill(new Date('2026-11-25T12:00Z')));
    clock.now = new Date('2026-12-03T12:00Z');
    expect((await list()).suggestions).toEqual([
      { kind: 'rating', timeClass: 'rapid', target: 1500 },
      { kind: 'clean-games', target: 5 },
      { kind: 'puzzles-week', target: 45 },
      { kind: 'accuracy', target: 75 },
      { kind: 'fix-mistakes', target: 3 },
    ]);
    await create({ kind: 'rating', target: 1500, timeClass: 'rapid' });
    await create({ kind: 'accuracy', target: 75 });
    expect((await list()).suggestions.map((s) => s.kind)).toEqual([
      'clean-games',
      'puzzles-week',
      'fix-mistakes',
    ]);
    await create({ kind: 'clean-games', target: 5 });
    expect((await list()).suggestions).toEqual([]);
  });

  it('suggests an accuracy goal above the last games, not the all-games average', async () => {
    const { list, data, setProfile } = await setup();
    setProfile({
      accuracy: 80,
      perGame: { mistakes: 1, blunders: 0.5, missedWins: 0, notes: 0 },
      timeClasses: [],
    });
    for (let i = 0; i < 12; i++) {
      data.accuracies.push({ at: new Date(Date.UTC(2026, 10, 1 + i)), accuracy: i < 2 ? 60 : 89 });
    }
    const goal = (await list()).suggestions.find((s) => s.kind === 'accuracy');
    expect(goal?.target).toBeGreaterThan(89);
  });

  it('suggests early goals first to a new player', async () => {
    const { list, data, makeNew, setProfile } = await setup();
    expect((await list()).suggestions.map((s) => s.kind)).toEqual(['puzzles-week']);
    await makeNew();
    data.adaptive = 550;
    expect((await list()).suggestions).toEqual([
      { kind: 'lessons-passed', target: 3 },
      { kind: 'games-played', target: 5 },
      { kind: 'adaptive-level', target: 650 },
      { kind: 'theme-puzzles', theme: 'mateIn1', target: 10 },
      { kind: 'puzzles-week', target: 20 },
    ]);
    setProfile({
      perGame: { mistakes: 0, blunders: 0, missedWins: 0, notes: 0 },
      timeClasses: [],
      weaknesses: [{ kind: 'idea', key: 'fork', cost: 0.4 }],
    });
    expect((await list()).suggestions).toContainEqual({
      kind: 'theme-puzzles',
      theme: 'fork',
      target: 10,
    });
  });

  it('counts early goals from the day they are set', async () => {
    const { create, list, data, clock } = await setup();
    const old = new Date('2026-12-01T12:00Z');
    data.games.push(old);
    data.lessons.push(old);
    data.themeSolved.push({ theme: 'fork', at: old });
    data.adaptive = 500;
    expect((await create({ kind: 'theme-puzzles', target: 2 })).statusCode).toBe(400);
    for (const goal of [
      { kind: 'games-played', target: 2 },
      { kind: 'lessons-passed', target: 1 },
      { kind: 'theme-puzzles', target: 2, theme: 'fork' },
    ]) {
      expect((await create(goal)).statusCode).toBe(201);
    }
    clock.now = new Date('2026-12-04T12:00Z');
    data.games.push(clock.now);
    data.lessons.push(clock.now);
    data.themeSolved.push({ theme: 'fork', at: clock.now }, { theme: 'pin', at: clock.now });
    const goals = (await list()).goals;
    expect(goals.map((g) => [g.kind, g.current, g.theme, !!g.achievedAt])).toEqual([
      ['games-played', 1, null, false],
      ['lessons-passed', 1, null, true],
      ['theme-puzzles', 1, 'fork', false],
    ]);
  });

  it('starts a level goal from the grows-with-me rating', async () => {
    const { create, list, data } = await setup();
    data.adaptive = 500;
    const res = await create({ kind: 'adaptive-level', target: 600 });
    expect(res.json<GoalView>()).toMatchObject({ start: 500, current: 500, achievedAt: null });
    data.adaptive = 600;
    expect((await list()).goals[0]).toMatchObject({ current: 600, achievedAt: expect.any(String) });
  });

  it('deletes only the player’s own goals', async () => {
    const { app, create, list } = await setup();
    const { id } = (await create({ kind: 'clean-games', target: 3 })).json<GoalView>();
    const del = (goal: string) =>
      app.inject({ method: 'DELETE', url: `/goals/${goal}`, headers: auth });
    expect((await del('nope')).statusCode).toBe(400);
    expect((await del(MISSING)).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `/goals/${id}` })).statusCode).toBe(401);
    expect((await del(id)).statusCode).toBe(204);
    expect((await list()).goals).toEqual([]);
  });
});
