import { describe, expect, it } from 'vitest';
import {
  addDays,
  buildPlan,
  dayStart,
  isTimeZone,
  localDay,
  NO_ACTIVITY,
  planItemSchema,
  planProgress,
  planVisionGame,
  streakOf,
  trainingItems,
  type PlanInputs,
  type TrainingDay,
} from './training.js';

const counts = (due: number, fresh: number, total = due + fresh) => ({ due, new: fresh, total });
const inputs = (over: Partial<PlanInputs> = {}): PlanInputs => ({
  drill: { white: counts(0, 0), black: counts(0, 0) },
  mistakesDue: 0,
  endgames: { waiting: 0, lessonsLeft: 0 },
  weakestTheme: 'fork',
  reviewGame: null,
  ...over,
});
const gameId = '00000000-0000-4000-8000-000000000001';

describe('buildPlan', () => {
  it('asks to build a repertoire when there is none', () => {
    expect(buildPlan(inputs()).map((i) => i.kind)).toEqual(['build-repertoire', 'puzzles', 'game']);
  });

  it('drills the side with the most cards waiting, at most ten', () => {
    const plan = buildPlan(inputs({ drill: { white: counts(2, 1), black: counts(9, 8) } }));
    expect(plan[0]).toEqual({ kind: 'drill', color: 'black', target: 10 });
  });

  it('leaves the drill out when no card is waiting', () => {
    const plan = buildPlan(inputs({ drill: { white: counts(0, 0, 12), black: counts(0, 0) } }));
    expect(plan.map((i) => i.kind)).toEqual(['puzzles', 'game']);
  });

  it('plays a revenge game when a mistake is due, else opportunities on the weakest theme', () => {
    expect(buildPlan(inputs({ mistakesDue: 2 })).find((i) => i.kind === 'game')).toEqual({
      kind: 'game',
      revenge: true,
      theme: null,
    });
    expect(buildPlan(inputs()).find((i) => i.kind === 'game')).toEqual({
      kind: 'game',
      revenge: false,
      theme: 'fork',
    });
  });

  it('trains the endgames waiting, else one new lesson until the curriculum is done', () => {
    const endgames = (waiting: number, lessonsLeft: number) =>
      buildPlan(inputs({ endgames: { waiting, lessonsLeft } })).find((i) => i.kind === 'endgames');
    expect(endgames(7, 4)).toEqual({ kind: 'endgames', target: 3 });
    expect(endgames(2, 0)).toEqual({ kind: 'endgames', target: 2 });
    expect(endgames(0, 4)).toEqual({ kind: 'endgames', target: 1 });
    expect(endgames(0, 0)).toBeUndefined();
    expect(
      buildPlan(inputs({ endgames: { waiting: 1, lessonsLeft: 0 } })).map((i) => i.kind),
    ).toEqual(['build-repertoire', 'puzzles', 'endgames', 'game']);
  });

  it('reviews the newest unreviewed game, and the items survive the database', () => {
    const plan = buildPlan(
      inputs({
        reviewGame: { id: gameId, opponent: 'magnus', playedAt: new Date('2026-12-01T10:00:00Z') },
      }),
    );
    expect(plan.at(-1)).toEqual({
      kind: 'review',
      gameId,
      opponent: 'magnus',
      playedAt: '2026-12-01T10:00:00.000Z',
    });
    for (const item of plan) expect(planItemSchema.parse(item)).toEqual(item);
  });
});

describe('planProgress', () => {
  const plan = buildPlan(
    inputs({
      drill: { white: counts(3, 0), black: counts(0, 0) },
      reviewGame: { id: gameId, opponent: 'x', playedAt: new Date(0) },
    }),
  );

  it('counts each item against its target', () => {
    const view = planProgress([...plan, { kind: 'endgames', target: 2 }], {
      puzzles: 7,
      drills: 2,
      endgames: 1,
      games: 1,
      reviewed: [gameId],
      repertoireAdded: 0,
      lessons: 0,
      vision: 0,
    });
    expect(view.map((i) => [i.kind, i.progress, i.done])).toEqual([
      ['drill', 2, false],
      ['puzzles', 5, true],
      ['game', 1, true],
      ['review', 1, true],
      ['endgames', 1, false],
    ]);
  });

  it('marks nothing done on an empty day', () => {
    expect(planProgress(plan, NO_ACTIVITY).some((i) => i.done)).toBe(false);
  });

  it('counts a built repertoire and any other training item', () => {
    const [built] = planProgress([{ kind: 'build-repertoire' }], {
      ...NO_ACTIVITY,
      repertoireAdded: 4,
    });
    expect(built).toMatchObject({ progress: 1, done: true });
    expect(trainingItems({ ...NO_ACTIVITY, repertoireAdded: 4, puzzles: 1, endgames: 2 })).toBe(4);
  });
});

describe('a new player plan', () => {
  const title = { en: 'Check', fr: 'L’échec' };
  const newPlayer = (over: Partial<NonNullable<PlanInputs['newPlayer']>> = {}) => ({
    nextLesson: { id: 'check', title },
    visionPlays: {},
    ...over,
  });

  it('is one lesson, a few puzzles, one vision game and a game that grows with the player', () => {
    const plan = buildPlan(
      inputs({ newPlayer: newPlayer(), drill: { white: counts(3, 0), black: counts(0, 0) } }),
    );
    expect(plan).toEqual([
      { kind: 'lesson', lessonId: 'check', title },
      { kind: 'puzzles', target: 3 },
      { kind: 'vision', game: 'find-square' },
      { kind: 'game', revenge: false, theme: null, adaptive: true },
    ]);
    expect(plan.every((item) => planItemSchema.safeParse(item).success)).toBe(true);
  });

  it('drops the lesson once the path is done and brings back a mistake when one is due', () => {
    const plan = buildPlan(inputs({ newPlayer: newPlayer({ nextLesson: null }), mistakesDue: 2 }));
    expect(plan.map((i) => i.kind)).toEqual(['puzzles', 'vision', 'game']);
    expect(plan.at(-1)).toEqual({ kind: 'game', revenge: true, theme: null });
  });

  it('picks the vision game played least, the easiest on a tie', () => {
    expect(planVisionGame({})).toBe('find-square');
    expect(planVisionGame({ 'find-square': 2, 'name-square': 1 })).toBe('square-colour');
    expect(
      planVisionGame({
        'find-square': 1,
        'name-square': 1,
        'square-colour': 1,
        'knight-route': 1,
        'capture-pawns': 1,
        'find-checks': 1,
        'attacked-pieces': 0,
        'read-move': 1,
        'write-move': 1,
      }),
    ).toBe('attacked-pieces');
  });

  it('ticks the lesson and the vision game from the day activity', () => {
    const plan = buildPlan(inputs({ newPlayer: newPlayer() }));
    const done = planProgress(plan, { ...NO_ACTIVITY, lessons: 2, vision: 1, puzzles: 1 });
    expect(done.map((i) => [i.kind, i.progress, i.done])).toEqual([
      ['lesson', 1, true],
      ['puzzles', 1, false],
      ['vision', 1, true],
      ['game', 0, false],
    ]);
    expect(trainingItems({ ...NO_ACTIVITY, lessons: 2, vision: 1 })).toBe(3);
  });
});

describe('local days', () => {
  it('reads the date on the player calendar', () => {
    const at = new Date('2026-12-03T23:30:00Z');
    expect(localDay(at, 'UTC')).toBe('2026-12-03');
    expect(localDay(at, 'Europe/Paris')).toBe('2026-12-04');
    expect(localDay(at, 'America/Los_Angeles')).toBe('2026-12-03');
  });

  it('finds when a day starts, across DST changes', () => {
    expect(dayStart('2026-12-04', 'Europe/Paris').toISOString()).toBe('2026-12-03T23:00:00.000Z');
    expect(dayStart('2026-07-04', 'Europe/Paris').toISOString()).toBe('2026-07-03T22:00:00.000Z');
    // Clocks go forward at 02:00 on 29 March 2026 in Paris: the day starts at the winter offset.
    expect(dayStart('2026-03-29', 'Europe/Paris').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(dayStart('2026-03-30', 'Europe/Paris').toISOString()).toBe('2026-03-29T22:00:00.000Z');
    expect(dayStart('2011-12-30', 'Pacific/Apia').toISOString()).toBe('2011-12-30T10:00:00.000Z');
    // Santiago moves its clocks at midnight, so the day starts at 01:00 local.
    expect(dayStart('2026-09-06', 'America/Santiago').toISOString()).toBe(
      '2026-09-06T04:00:00.000Z',
    );
    expect(dayStart('2026-12-04', 'Asia/Kolkata').toISOString()).toBe('2026-12-03T18:30:00.000Z');
  });

  it('steps through days and checks zone names', () => {
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(isTimeZone('Europe/Paris')).toBe(true);
    expect(isTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('streakOf', () => {
  const day = (d: string, items = 1, planDone = true): TrainingDay => ({ day: d, items, planDone });

  it('counts days in a row and keeps the streak while today is open', () => {
    const days = [day('2026-11-30'), day('2026-12-01'), day('2026-12-02')];
    expect(streakOf(days, 'any', '2026-12-03')).toMatchObject({
      current: 3,
      best: 3,
      today: false,
    });
    expect(streakOf([...days, day('2026-12-03')], 'any', '2026-12-03')).toMatchObject({
      current: 4,
      today: true,
    });
  });

  it('follows the chosen rule', () => {
    const days = [day('2026-12-01', 3, false), day('2026-12-02', 6, true)];
    expect(streakOf(days, 'any', '2026-12-02').current).toBe(2);
    expect(streakOf(days, 'full', '2026-12-02').current).toBe(1);
  });

  it('freezes one missed day per week', () => {
    // Monday 30 Nov to Sunday 6 Dec 2026: Tuesday is missed and frozen.
    const days = [day('2026-11-30'), day('2026-12-01', 0), day('2026-12-02')];
    expect(streakOf(days, 'any', '2026-12-02')).toMatchObject({
      current: 2,
      frozen: ['2026-12-01'],
      freezeLeft: false,
    });
    // A second miss the same week breaks it.
    const twice = [...days, day('2026-12-03', 0), day('2026-12-04')];
    expect(streakOf(twice, 'any', '2026-12-04')).toMatchObject({ current: 1, best: 2, frozen: [] });
  });

  it('gives a new freeze each Monday', () => {
    // Sunday 6 Dec is frozen with week one's freeze, Monday 7 Dec with week two's.
    const days = [day('2026-12-05'), day('2026-12-08')];
    expect(streakOf(days, 'any', '2026-12-08')).toMatchObject({
      current: 2,
      frozen: ['2026-12-06', '2026-12-07'],
      freezeLeft: false,
    });
  });

  it('starts at zero with no history and never freezes before a streak', () => {
    expect(streakOf([], 'any', '2026-12-03')).toMatchObject({
      current: 0,
      best: 0,
      freezeLeft: true,
    });
    expect(streakOf([day('2026-12-01', 0)], 'any', '2026-12-03').frozen).toEqual([]);
  });
});
