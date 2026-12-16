import { describe, expect, it } from 'vitest';
import {
  goalReached,
  pickRevengeTarget,
  replayGoal,
  revengeWeight,
  scheduleRevenge,
} from './revenge.js';

const now = new Date('2026-12-02T12:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe('scheduleRevenge', () => {
  const fresh = { status: 'new' as const, timesFixed: 0, card: null };

  it('counts a fixed encounter as a clean solve', () => {
    const schedule = scheduleRevenge(fresh, 'fixed', now);
    expect(schedule).toMatchObject({ status: 'improving', timesFixed: 1 });
    expect(schedule.nextDueAt.getTime()).toBeGreaterThan(now.getTime());
  });

  it('counts a fix found with the thinking routine like a solve with a hint', () => {
    expect(scheduleRevenge(fresh, 'fixed', now, true)).toMatchObject({ timesFixed: 0 });
  });

  it('marks a repeat as repeated and resets the run', () => {
    const improving = { status: 'improving' as const, timesFixed: 2, card: null };
    expect(scheduleRevenge(improving, 'repeated', now)).toMatchObject({
      status: 'repeated',
      timesFixed: 0,
    });
  });

  it('fixes a mistake after three clean encounters in a row', () => {
    let state: Parameters<typeof scheduleRevenge>[0] = fresh;
    for (let i = 0; i < 3; i++) state = scheduleRevenge(state, 'fixed', now);
    expect(state.status).toBe('fixed');
  });
});

describe('pickRevengeTarget', () => {
  const candidate = (overrides: Partial<Parameters<typeof revengeWeight>[0]> = {}) => ({
    status: 'new' as const,
    timesSeen: 1,
    nextDueAt: null,
    playedAt: now,
    ...overrides,
  });

  it('prefers due, repeated and recent mistakes and never a fixed one', () => {
    const base = revengeWeight(candidate(), now);
    expect(revengeWeight(candidate({ status: 'fixed' }), now)).toBe(0);
    expect(revengeWeight(candidate({ timesSeen: 3 }), now)).toBe(base * 3);
    expect(revengeWeight(candidate({ nextDueAt: daysAgo(-2) }), now)).toBe(base / 3);
    expect(revengeWeight(candidate({ playedAt: daysAgo(30) }), now)).toBe(base / 2);
  });

  it('draws by weight', () => {
    const light = { ...candidate(), id: 'light' };
    const heavy = { ...candidate({ timesSeen: 3 }), id: 'heavy' };
    expect(pickRevengeTarget([light, heavy], now, () => 0)?.id).toBe('light');
    expect(pickRevengeTarget([light, heavy], now, () => 0.3)?.id).toBe('heavy');
    expect(pickRevengeTarget([light, heavy], now, () => 0.999)?.id).toBe('heavy');
  });

  it('finds nothing when every mistake is fixed', () => {
    expect(pickRevengeTarget([candidate({ status: 'fixed' })], now)).toBeNull();
    expect(pickRevengeTarget([], now)).toBeNull();
  });
});

describe('replayGoal', () => {
  it('aims to win a won position, to hold a balanced one, and at nothing in a lost one', () => {
    expect(replayGoal(80)).toBe('win');
    expect(replayGoal(65)).toBe('win');
    expect(replayGoal(50)).toBe('draw');
    expect(replayGoal(35)).toBe('draw');
    expect(replayGoal(20)).toBeNull();
    expect(replayGoal(null)).toBeNull();
  });

  it('counts a win for either goal and a draw only for a draw goal', () => {
    expect(goalReached('win', 'win')).toBe(true);
    expect(goalReached('win', 'draw')).toBe(false);
    expect(goalReached('draw', 'draw')).toBe(true);
    expect(goalReached('draw', 'win')).toBe(true);
    expect(goalReached('draw', 'loss')).toBe(false);
  });
});
