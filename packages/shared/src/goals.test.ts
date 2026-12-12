import { describe, expect, it } from 'vitest';
import { goalInputSchema } from './goals.schema.js';
import { goalProgress, suggestGoals, type GoalMetrics, type SuggestionContext } from './goals.js';
import type { PlayerProfile } from './profile.js';

const metrics = (over: Partial<GoalMetrics> = {}): GoalMetrics => ({
  rating: null,
  cleanGames: 0,
  puzzlesThisWeek: 0,
  accuracies: [],
  fixed: 0,
  gamesPlayed: 0,
  themePuzzles: 0,
  lessonsPassed: 0,
  adaptiveRating: null,
  ...over,
});
const ctx = (over: Partial<SuggestionContext> = {}): SuggestionContext => ({
  ratings: {},
  puzzlesLastWeek: 0,
  openFamilies: 0,
  active: [],
  ...over,
});
const stats = (timeClass: string, games: number) => ({
  timeClass,
  games,
  wins: 0,
  draws: 0,
  losses: 0,
  accuracy: null,
});
const profile = (over: Partial<PlayerProfile> = {}): PlayerProfile =>
  ({
    accuracy: 71.6,
    perGame: { mistakes: 2, blunders: 1.4, missedWins: 0, notes: 0 },
    timeClasses: [stats('blitz', 40), stats('rapid', 120), stats('daily', 300)],
    ...over,
  }) as PlayerProfile;

describe('goalInputSchema', () => {
  it('needs a rated time class for a rating goal', () => {
    expect(goalInputSchema.safeParse({ kind: 'rating', target: 1500 }).success).toBe(false);
    expect(
      goalInputSchema.safeParse({ kind: 'rating', target: 1500, timeClass: 'daily' }).success,
    ).toBe(false);
    expect(
      goalInputSchema.safeParse({ kind: 'rating', target: 1500, timeClass: 'rapid' }).success,
    ).toBe(true);
  });

  it('bounds the targets', () => {
    expect(goalInputSchema.safeParse({ kind: 'accuracy', target: 100 }).success).toBe(false);
    expect(goalInputSchema.safeParse({ kind: 'clean-games', target: 0 }).success).toBe(false);
    expect(goalInputSchema.safeParse({ kind: 'puzzles-week', target: 2.5 }).success).toBe(false);
    expect(goalInputSchema.safeParse({ kind: 'adaptive-level', target: 400 }).success).toBe(false);
    expect(goalInputSchema.safeParse({ kind: 'adaptive-level', target: 450 }).success).toBe(true);
  });

  it('needs a Lichess theme for a theme goal', () => {
    const goal = { kind: 'theme-puzzles', target: 10 };
    expect(goalInputSchema.safeParse(goal).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...goal, theme: 'nope' }).success).toBe(false);
    expect(goalInputSchema.safeParse({ ...goal, theme: 'fork' }).success).toBe(true);
  });
});

describe('goalProgress', () => {
  it('reads the rating, clean games and puzzles as they are', () => {
    const m = metrics({ rating: 1510, cleanGames: 2, puzzlesThisWeek: 30 });
    expect(goalProgress({ kind: 'rating', target: 1500, params: {} }, m)).toEqual({
      current: 1510,
      done: true,
    });
    expect(goalProgress({ kind: 'clean-games', target: 3, params: {} }, m)).toEqual({
      current: 2,
      done: false,
    });
    expect(goalProgress({ kind: 'puzzles-week', target: 30, params: {} }, m).done).toBe(true);
  });

  it('has no rating before the first rated game', () => {
    expect(goalProgress({ kind: 'rating', target: 1500, params: {} }, metrics())).toEqual({
      current: null,
      done: false,
    });
  });

  it('averages accuracy over the last ten games once there are five', () => {
    const goal = { kind: 'accuracy' as const, target: 80, params: {} };
    expect(goalProgress(goal, metrics({ accuracies: [90, 90, 90, 90] })).current).toBeNull();
    expect(goalProgress(goal, metrics({ accuracies: [80, 81, 82, 83, 84] })).current).toBe(82);
    const twelve = [...Array<number>(10).fill(85), 0, 0];
    expect(goalProgress(goal, metrics({ accuracies: twelve }))).toEqual({
      current: 85,
      done: true,
    });
  });

  it('counts mistakes fixed since the goal was set', () => {
    const goal = { kind: 'fix-mistakes' as const, target: 3, params: { start: 4 } };
    expect(goalProgress(goal, metrics({ fixed: 6 }))).toEqual({ current: 2, done: false });
    expect(goalProgress(goal, metrics({ fixed: 7 })).done).toBe(true);
    expect(goalProgress(goal, metrics({ fixed: 2 })).current).toBe(0);
  });
});

describe('goalProgress for early goals', () => {
  const at = (
    kind: 'games-played' | 'theme-puzzles' | 'lessons-passed',
    over: Partial<GoalMetrics>,
  ) => goalProgress({ kind, target: 3, params: {} }, metrics(over));

  it('counts games, theme puzzles and lessons since the goal was set', () => {
    expect(at('games-played', { gamesPlayed: 2 })).toEqual({ current: 2, done: false });
    expect(at('theme-puzzles', { themePuzzles: 3 })).toEqual({ current: 3, done: true });
    expect(at('lessons-passed', { lessonsPassed: 4 })).toEqual({ current: 4, done: true });
  });

  it('reads the grows-with-me rating, none before the first game', () => {
    const goal = { kind: 'adaptive-level' as const, target: 500, params: { start: 400 } };
    expect(goalProgress(goal, metrics())).toEqual({ current: null, done: false });
    expect(goalProgress(goal, metrics({ adaptiveRating: 500 }))).toEqual({
      current: 500,
      done: true,
    });
  });
});

describe('suggestGoals', () => {
  it('suggests a step for every kind from the profile', () => {
    const out = suggestGoals(
      profile(),
      ctx({ ratings: { rapid: 1432, blitz: 1300 }, puzzlesLastWeek: 22, openFamilies: 8 }),
    );
    expect(out).toEqual([
      { kind: 'rating', timeClass: 'rapid', target: 1500 },
      { kind: 'clean-games', target: 3 },
      { kind: 'puzzles-week', target: 35 },
      { kind: 'accuracy', target: 77 },
      { kind: 'fix-mistakes', target: 5 },
    ]);
  });

  it('picks the next fifty above a round rating', () => {
    const out = suggestGoals(profile(), ctx({ ratings: { rapid: 1450 } }));
    expect(out[0]).toEqual({ kind: 'rating', timeClass: 'rapid', target: 1550 });
  });

  it('falls back to a played time class that has a rating', () => {
    const out = suggestGoals(profile(), ctx({ ratings: { blitz: 1300, daily: 1800 } }));
    expect(out[0]).toEqual({ kind: 'rating', timeClass: 'blitz', target: 1400 });
  });

  it('asks for more clean games when blunders are rare', () => {
    const p = profile({ perGame: { mistakes: 1, blunders: 0.4, missedWins: 0, notes: 0 } });
    expect(suggestGoals(p, ctx())).toContainEqual({ kind: 'clean-games', target: 5 });
  });

  it('keeps the puzzle target between 20 and 200', () => {
    const target = (n: number) =>
      suggestGoals(null, ctx({ puzzlesLastWeek: n })).find((g) => g.kind === 'puzzles-week')
        ?.target;
    expect(target(0)).toBe(20);
    expect(target(500)).toBe(200);
  });

  it('caps accuracy and fixes at what is reachable', () => {
    const out = suggestGoals(profile({ accuracy: 93 }), ctx({ openFamilies: 2 }));
    expect(out).toContainEqual({ kind: 'accuracy', target: 95 });
    expect(out).toContainEqual({ kind: 'fix-mistakes', target: 2 });
  });

  it('aims the accuracy goal above the recent average the goal measures', () => {
    const out = suggestGoals(profile({ accuracy: 80 }), ctx({ recentAccuracy: 89.3 }));
    expect(out).toContainEqual({ kind: 'accuracy', target: 94 });
  });

  it('suggests no accuracy goal once the recent average reaches the cap', () => {
    const out = suggestGoals(profile({ accuracy: 80 }), ctx({ recentAccuracy: 95.2 }));
    expect(out.map((g) => g.kind)).not.toContain('accuracy');
  });

  it('suggests only puzzles without a profile', () => {
    expect(suggestGoals(null, ctx()).map((g) => g.kind)).toEqual(['puzzles-week']);
  });

  it('leaves out kinds that already have a goal', () => {
    const out = suggestGoals(profile(), ctx({ active: ['puzzles-week', 'accuracy'] }));
    expect(out.map((g) => g.kind)).toEqual(['clean-games']);
  });

  it('puts the early goals first for a new player', () => {
    const out = suggestGoals(null, ctx({ newPlayer: { adaptiveRating: 550, theme: 'mateIn1' } }));
    expect(out).toEqual([
      { kind: 'lessons-passed', target: 3 },
      { kind: 'games-played', target: 5 },
      { kind: 'adaptive-level', target: 650 },
      { kind: 'theme-puzzles', theme: 'mateIn1', target: 10 },
      { kind: 'puzzles-week', target: 20 },
    ]);
  });

  it('starts the level goal from the first level and stops at the top', () => {
    const level = (adaptiveRating: number | null) =>
      suggestGoals(null, ctx({ newPlayer: { adaptiveRating, theme: 'fork' } })).find(
        (g) => g.kind === 'adaptive-level',
      );
    expect(level(null)).toEqual({ kind: 'adaptive-level', target: 500 });
    expect(level(2750)).toEqual({ kind: 'adaptive-level', target: 2800 });
    expect(level(2800)).toBeUndefined();
  });

  it('leaves out early kinds that already have a goal', () => {
    const out = suggestGoals(
      null,
      ctx({ active: ['lessons-passed'], newPlayer: { adaptiveRating: null, theme: 'fork' } }),
    );
    expect(out.map((g) => g.kind)).not.toContain('lessons-passed');
  });
});
