import type { MoveView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { clocksOf, formatClock, formatDuration, spentMs } from './clock.js';

const move = (ply: number, clockMs: number | null) => ({ ply, clockMs }) as MoveView;

describe('formatClock', () => {
  it('shows minutes, hours, and tenths under ten seconds', () => {
    expect(formatClock(581_000)).toBe('9:41');
    expect(formatClock(3_725_000)).toBe('1:02:05');
    expect(formatClock(7_300)).toBe('0:07.3');
    expect(formatClock(59_900)).toBe('0:59');
  });
});

describe('formatDuration', () => {
  it('rounds to whole seconds', () => {
    expect(formatDuration(1_900)).toBe('0:02');
    expect(formatDuration(400)).toBe('0:00');
    expect(formatDuration(20_600)).toBe('0:21');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
});

describe('clocksOf and spentMs', () => {
  const moves = [move(1, 178_000), move(2, 180_000), move(3, 170_000), move(4, null)];

  it('keeps the clocks of live games only', () => {
    expect(clocksOf(moves, '180+2')).toEqual({ 1: 178_000, 2: 180_000, 3: 170_000 });
    expect(clocksOf(moves, '1/86400')).toEqual({});
  });

  it('counts the increment in the time spent', () => {
    const clocks = clocksOf(moves, '180+2');
    expect(spentMs(clocks, 1, '180+2')).toBe(4_000);
    expect(spentMs(clocks, 2, '180+2')).toBe(2_000);
    expect(spentMs(clocks, 3, '180+2')).toBe(10_000);
    expect(spentMs(clocks, 4, '180+2')).toBeNull();
  });
});
