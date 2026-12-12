import type {
  ActivityRow,
  RepertoireCardRow,
  TrainingDayRow,
  TrainingRepo,
  TrainingSettingsRow,
} from '@sparring/db';
import { ENDGAME_LESSONS, localDay, type DailyPlanView } from '@sparring/shared';
import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { hashToken, memoryPlayerRepo } from '../players/repo.js';
import { trainingRoutes, type TrainingDeps } from './routes.js';

const auth = { authorization: 'Bearer bob-token' };
const GAME = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';

type Event =
  | { kind: 'puzzle' | 'drill' | 'endgame' | 'repertoire' | 'lesson' | 'vision'; at: Date }
  | { kind: 'game'; at: Date; plies: number }
  | { kind: 'review'; at: Date; gameId: string };

function memoryTraining() {
  const settings: TrainingSettingsRow = { timeZone: null, streakRule: 'any' };
  const plans = new Map<string, unknown>();
  const stored = new Map<string, TrainingDayRow>();
  const events: Event[] = [];
  const unreviewed = [{ id: GAME, opponent: 'magnus', playedAt: new Date('2026-12-01T10:00Z') }];
  const repo: TrainingRepo = {
    settings: async () => ({ ...settings }),
    setTimeZone: async (_, timeZone) => void (settings.timeZone = timeZone),
    setStreakRule: async (_, rule) => void (settings.streakRule = rule),
    async savePlan(_, day, items) {
      if (!plans.has(day)) plans.set(day, items);
      return plans.get(day);
    },
    replacePlan: async (_, day, items) => void plans.set(day, items),
    plan: async (_, day) => plans.get(day) ?? null,
    plansSince: async (_, day) =>
      [...plans].filter(([d]) => d >= day).map(([d, items]) => ({ day: d, items })),
    newestUnreviewed: async () => unreviewed[0] ?? null,
    recentWarnings: async () => [],
    async markReviewed(_, gameId) {
      if (gameId !== GAME) return false;
      unreviewed.splice(0);
      events.push({ kind: 'review', at: new Date(), gameId });
      return true;
    },
    recordBotGame: async () => {},
    async activity(_, { from, to, timeZone, minPlies }) {
      const days = new Map<string, ActivityRow>();
      for (const e of events) {
        if (e.at < from || e.at >= to) continue;
        if (e.kind === 'game' && e.plies < minPlies) continue;
        const day = localDay(e.at, timeZone);
        const row = days.get(day) ?? {
          puzzles: 0,
          drills: 0,
          endgames: 0,
          games: 0,
          reviewed: [],
          repertoireAdded: 0,
          lessons: 0,
          vision: 0,
        };
        if (e.kind === 'puzzle') row.puzzles++;
        if (e.kind === 'drill') row.drills++;
        if (e.kind === 'endgame') row.endgames++;
        if (e.kind === 'game') row.games++;
        if (e.kind === 'repertoire') row.repertoireAdded++;
        if (e.kind === 'lesson') row.lessons++;
        if (e.kind === 'vision') row.vision++;
        if (e.kind === 'review') row.reviewed.push(e.gameId);
        days.set(day, row);
      }
      return days;
    },
    firstActivity: async () =>
      events.length ? new Date(Math.min(...events.map((e) => e.at.getTime()))) : null,
    days: async () => [...stored.values()].sort((a, b) => a.day.localeCompare(b.day)),
    saveDays: async (_, days) => days.forEach((d) => stored.set(d.day, d)),
  };
  return { repo, settings, plans, stored, events };
}

async function setup(start = '2026-12-03T12:00:00Z') {
  const players = memoryPlayerRepo();
  const bob = await players.createChesscom('bob');
  await players.addToken(bob.id, hashToken('bob-token'));
  const training = memoryTraining();
  let mistakesDue = 0;
  const endgames = { due: 0, unseen: 0, completed: ENDGAME_LESSONS.length };
  const moves: RepertoireCardRow[] = [];
  const clock = { now: new Date(start) };
  const lessons: { lessonId: string; best: number; attempts: number; passedAt: Date | null }[] = [];
  const vision: { game: string; best: number; last: number; plays: number }[] = [];
  const deps: TrainingDeps = {
    repo: training.repo,
    players,
    games: {
      puzzlesWaiting: async () => ({ review: mistakesDue, unseen: 0 }),
      profile: async () => ({
        weaknesses: [
          { kind: 'idea', key: 'fork', cost: 3 },
          { kind: 'idea', key: 'pin', cost: 8 },
        ],
      }),
    },
    repertoire: {
      moves: async (_, color) => (color === 'white' ? moves : []),
      fixes: async () => [],
    },
    endgames: {
      waiting: async () => ({ due: endgames.due, unseen: endgames.unseen }),
      lessons: async () =>
        ENDGAME_LESSONS.slice(0, endgames.completed).map((l) => ({
          lessonId: l.id,
          completedAt: new Date(0),
          status: 'improving' as const,
          timesSeen: 1,
          timesFixed: 1,
          card: null,
          nextDueAt: null,
        })),
    },
    lessons: { progress: async () => lessons },
    placements: { last: async () => null },
    vision: { scores: async () => vision },
    now: () => clock.now,
  };
  const app = Fastify();
  await app.register(trainingRoutes, deps);
  const plan = async (tz = 'Europe/Paris') => {
    const res = await app.inject({
      url: `/training/plan?tz=${encodeURIComponent(tz)}`,
      headers: auth,
    });
    expect(res.statusCode).toBe(200);
    return res.json<DailyPlanView>();
  };
  return {
    app,
    plan,
    clock,
    training,
    moves,
    endgames,
    lessons,
    vision,
    newLevel: () => players.setLevel(bob.id, 'new'),
    due: (n: number) => void (mistakesDue = n),
  };
}

describe('training routes', () => {
  it('needs a device token and a real time zone', async () => {
    const { app } = await setup();
    expect((await app.inject({ url: '/training/plan?tz=Europe/Paris' })).statusCode).toBe(401);
    const bad = await app.inject({ url: '/training/plan?tz=Mars/Olympus', headers: auth });
    expect(bad.statusCode).toBe(400);
  });

  it("rebuilds the day's plan until it is started, then keeps it", async () => {
    const { plan, training, due, moves } = await setup();
    const first = await plan();
    expect(first.day).toBe('2026-12-03');
    expect(first.items.map((i) => i.kind)).toEqual([
      'build-repertoire',
      'puzzles',
      'game',
      'review',
    ]);
    expect(first.items[2]).toMatchObject({ kind: 'game', revenge: false, theme: 'pin' });
    expect(first.items[3]).toMatchObject({ gameId: GAME, opponent: 'magnus' });
    expect(training.settings.timeZone).toBe('Europe/Paris');

    due(2);
    const rebuilt = await plan();
    expect(rebuilt.items[2]).toMatchObject({ kind: 'game', revenge: true });
    expect(training.stored.get('2026-12-03')?.planDone).toBe(false);
    expect(training.plans.get('2026-12-03')).toEqual(
      rebuilt.items.map(({ done: _, progress: __, ...item }) => item),
    );

    training.events.push({ kind: 'puzzle', at: new Date('2026-12-03T12:05:00Z') });
    due(0);
    moves.push({ position: 'start', uci: 'e2e4', san: 'e4', own: true, card: null });
    const started = await plan();
    expect(started.items.map(({ done: _, progress: __, ...item }) => item)).toEqual(
      rebuilt.items.map(({ done: _, progress: __, ...item }) => item),
    );
    expect(started.items[1]).toMatchObject({ kind: 'puzzles', progress: 1 });
  });

  it('counts the progress of the local day', async () => {
    const { plan, training, clock } = await setup('2026-12-03T23:30:00Z');
    // 23:30 UTC is already 4 December in Paris; 22:30 UTC is still the 3rd.
    training.events.push(
      { kind: 'puzzle', at: new Date('2026-12-03T22:30:00Z') },
      { kind: 'puzzle', at: new Date('2026-12-03T23:10:00Z') },
      { kind: 'puzzle', at: new Date('2026-12-03T23:20:00Z') },
      { kind: 'game', at: new Date('2026-12-03T23:15:00Z'), plies: 8 },
      { kind: 'game', at: new Date('2026-12-03T23:25:00Z'), plies: 40 },
    );
    const view = await plan();
    expect(view.day).toBe('2026-12-04');
    expect(view.items.map((i) => [i.kind, i.progress, i.done])).toEqual([
      ['build-repertoire', 0, false],
      ['puzzles', 2, false],
      ['game', 1, true],
      ['review', 0, false],
    ]);
    expect(view.done).toBe(false);
    expect(view.streak).toMatchObject({ current: 2, today: true });

    clock.now = new Date('2026-12-03T23:40:00Z');
    expect((await plan('UTC')).day).toBe('2026-12-03');
  });

  it('plans the endgames waiting, else a new lesson, and counts them apart from puzzles', async () => {
    const { plan, training, endgames, clock } = await setup();
    endgames.due = 1;
    endgames.unseen = 4;
    const now = new Date('2026-12-03T12:10:00Z');
    training.events.push(
      { kind: 'endgame', at: now },
      { kind: 'endgame', at: now },
      { kind: 'puzzle', at: now },
    );
    const view = await plan();
    expect(view.items.map((i) => [i.kind, i.progress, i.done])).toEqual([
      ['build-repertoire', 0, false],
      ['puzzles', 1, false],
      ['endgames', 2, false],
      ['game', 0, false],
      ['review', 0, false],
    ]);

    endgames.due = 0;
    endgames.unseen = 0;
    endgames.completed = 3;
    clock.now = new Date('2026-12-04T12:00:00Z');
    expect((await plan()).items.find((i) => i.kind === 'endgames')).toMatchObject({ target: 1 });
  });

  it('gives a new player a lesson, puzzles, a vision game and a game that grows with them', async () => {
    const { plan, training, lessons, vision, newLevel } = await setup();
    await newLevel();
    lessons.push({ lessonId: 'rook-and-bishop', best: 3, attempts: 1, passedAt: new Date(0) });
    vision.push({ game: 'find-square', best: 4, last: 4, plays: 3 });
    const first = await plan();
    expect(first.items.map(({ done: _, progress: __, ...item }) => item)).toEqual([
      {
        kind: 'lesson',
        lessonId: 'knight-and-pawn',
        title: expect.objectContaining({ en: expect.any(String) }),
      },
      { kind: 'puzzles', target: 3 },
      { kind: 'vision', game: 'name-square' },
      { kind: 'game', revenge: false, theme: null, adaptive: true },
    ]);

    training.events.push(
      { kind: 'lesson', at: new Date('2026-12-03T12:01:00Z') },
      { kind: 'vision', at: new Date('2026-12-03T12:02:00Z') },
    );
    const started = await plan();
    expect(started.items.map((i) => [i.kind, i.done])).toEqual([
      ['lesson', true],
      ['puzzles', false],
      ['vision', true],
      ['game', false],
    ]);
  });

  it('marks a reviewed game and finishes the plan with it', async () => {
    const { app, plan, training } = await setup();
    await plan();
    const own = await app.inject({ method: 'POST', url: `/games/${GAME}/reviewed`, headers: auth });
    expect(own.statusCode).toBe(204);
    const other = await app.inject({
      method: 'POST',
      url: `/games/${OTHER}/reviewed`,
      headers: auth,
    });
    expect(other.statusCode).toBe(404);
    const now = new Date('2026-12-03T12:30:00Z');
    training.events.splice(0, 1, { kind: 'review', at: now, gameId: GAME });
    training.events.push(
      { kind: 'repertoire', at: now },
      { kind: 'game', at: now, plies: 30 },
      ...Array.from({ length: 5 }, () => ({ kind: 'puzzle' as const, at: now })),
    );
    const view = await plan();
    expect(view.items.every((i) => i.done)).toBe(true);
    expect(view.done).toBe(true);
    expect(training.stored.get('2026-12-03')).toEqual({
      day: '2026-12-03',
      items: 8,
      planDone: true,
    });
  });

  it('keeps the streak by the chosen rule, with a freeze', async () => {
    const { app, plan, training, clock } = await setup('2026-11-30T12:00:00Z');
    // Monday: the full plan. Tuesday: nothing (frozen). Wednesday: one puzzle.
    const fullDay = (at: Date) => {
      training.events.push(
        { kind: 'review', at, gameId: GAME },
        { kind: 'repertoire', at },
        { kind: 'game', at, plies: 30 },
        ...Array.from({ length: 5 }, () => ({ kind: 'puzzle' as const, at })),
      );
    };
    fullDay(new Date('2026-11-30T12:00:00Z'));
    expect((await plan()).done).toBe(true);
    clock.now = new Date('2026-12-02T12:00:00Z');
    training.events.push({ kind: 'puzzle', at: clock.now });
    expect((await plan()).streak).toMatchObject({
      rule: 'any',
      current: 2,
      today: true,
      frozen: ['2026-12-01'],
      freezeLeft: false,
    });
    expect([...training.stored.keys()]).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);

    const res = await app.inject({
      method: 'PATCH',
      url: '/training/settings',
      headers: auth,
      payload: { streakRule: 'full' },
    });
    expect(res.json()).toEqual({ streakRule: 'full' });
    expect((await plan()).streak).toMatchObject({ rule: 'full', current: 1, today: false });
  });
});
