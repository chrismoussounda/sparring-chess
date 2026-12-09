import type { GoalView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { goalShare } from './goals.js';

const goal = (over: Partial<GoalView>): GoalView => ({
  id: 'g',
  kind: 'clean-games',
  target: 4,
  timeClass: null,
  theme: null,
  start: null,
  current: 1,
  createdAt: '2026-12-03T10:00:00Z',
  achievedAt: null,
  ...over,
});

describe('goalShare', () => {
  it('counts from zero', () => {
    expect(goalShare(goal({}))).toBe(0.25);
    expect(goalShare(goal({ current: null }))).toBe(0);
  });

  it('measures a rating goal from where it started', () => {
    expect(goalShare(goal({ kind: 'rating', start: 1000, target: 1100, current: 1050 }))).toBe(0.5);
    expect(goalShare(goal({ kind: 'rating', start: 1000, target: 1100, current: 980 }))).toBe(0);
  });

  it('measures a level goal from the level it was set at', () => {
    const level = { kind: 'adaptive-level' as const, target: 600 };
    expect(goalShare(goal({ ...level, start: 500, current: 550 }))).toBe(0.5);
    expect(goalShare(goal({ ...level, start: null, current: 450 }))).toBe(0);
  });

  it('is full once reached, even if it slipped back', () => {
    expect(goalShare(goal({ current: 2, achievedAt: '2026-12-03T12:00:00Z' }))).toBe(1);
  });
});
