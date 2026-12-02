import { describe, expect, it } from 'vitest';
import {
  routinePlan,
  scoreCandidates,
  scorePicks,
  thinkingProfile,
  thinkingRunSchema,
  type ThinkingProfile,
} from './thinking.js';

const profile = (runs: number, averages: number[]): ThinkingProfile => ({
  runs,
  steps: Object.fromEntries(
    (['change', 'forcing', 'loose', 'plan', 'candidates'] as const).map((step, i) => [
      step,
      { runs, average: averages[i]!, skipped: 0 },
    ]),
  ),
});

describe('scorePicks', () => {
  it('rewards right picks and costs wrong or missing ones', () => {
    expect(scorePicks(['e4', 'd4'], ['e4', 'd4'])).toBe(1);
    expect(scorePicks(['e4'], ['e4', 'd4'])).toBe(0.5);
    expect(scorePicks(['e4', 'h7'], ['e4'])).toBe(0.5);
    expect(scorePicks([], [])).toBe(1);
    expect(scorePicks([], ['e4'])).toBe(0);
  });
});

describe('scoreCandidates', () => {
  it('scores the best candidate checked and asks for at least two', () => {
    expect(scoreCandidates([60, 48], 62)).toBe(1);
    expect(scoreCandidates([50], 62)).toBe(0.25);
    expect(scoreCandidates([30, 20], 62)).toBe(0);
    expect(scoreCandidates([], 62)).toBe(0);
  });
});

describe('routinePlan', () => {
  it('guides every step at first', () => {
    expect(routinePlan(null)).toEqual({ kind: 'full' });
    expect(routinePlan(profile(4, [0, 0, 0, 0, 0]))).toEqual({ kind: 'full' });
  });

  it('then keeps the two weakest steps', () => {
    expect(routinePlan(profile(8, [0.9, 0.4, 0.6, 0.5, 0.9]))).toEqual({
      kind: 'focus',
      steps: ['forcing', 'plan'],
    });
    expect(routinePlan(profile(8, [0.9, 0.75, 0.9, 0.9, 0.9]))).toEqual({
      kind: 'focus',
      steps: ['forcing'],
    });
  });

  it('ends with a reminder once every step scores well', () => {
    expect(routinePlan(profile(8, [0.9, 0.85, 0.8, 0.95, 0.9]))).toEqual({ kind: 'reminder' });
  });
});

describe('thinkingRunSchema', () => {
  it('takes scores for some steps, null for a skipped one', () => {
    const run = {
      source: 'puzzle',
      fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
      scores: { change: 1, plan: null },
      guided: true,
    };
    expect(thinkingRunSchema.parse(run)).toEqual(run);
    expect(thinkingRunSchema.safeParse({ ...run, scores: { change: 2 } }).success).toBe(false);
  });
});

describe('thinkingProfile', () => {
  it('averages each step over the runs that showed it, skips counting as 0', () => {
    const profile = thinkingProfile([
      { change: 1, loose: null },
      { change: 0.5 },
      { change: 0, loose: 1 },
    ]);
    expect(profile.runs).toBe(3);
    expect(profile.steps.change).toEqual({ runs: 3, average: 0.5, skipped: 0 });
    expect(profile.steps.loose).toEqual({ runs: 2, average: 0.5, skipped: 1 });
    expect(profile.steps.plan).toBeUndefined();
  });
});
