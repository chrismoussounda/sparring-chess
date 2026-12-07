import type { LearnUnitView, LearnView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { findLesson, focusUnit, unitPassedCount } from './path.js';

const lesson = (id: string, status: 'locked' | 'open' | 'passed') => ({
  id,
  kind: 'lesson' as const,
  status,
  best: null,
  total: 3,
});

const pieces: LearnUnitView = {
  unit: 'pieces',
  status: 'passed',
  lessons: [lesson('rook', 'passed'), lesson('bishop', 'passed')],
};
const checkmate: LearnUnitView = {
  unit: 'checkmate',
  status: 'open',
  lessons: [lesson('mate-one', 'passed'), lesson('mate-two', 'open')],
};
const patterns: LearnUnitView = {
  unit: 'mate-patterns',
  status: 'locked',
  lessons: [lesson('back-rank', 'locked')],
};

const view = (next: string | null, units = [pieces, checkmate, patterns]): LearnView => ({
  startUnit: 'pieces',
  next,
  units,
});

describe('focusUnit', () => {
  it('opens the unit holding the suggested lesson', () => {
    expect(focusUnit(view('rook'))).toBe('pieces');
  });

  it('falls back to the first open unit, then the last one, then the start unit', () => {
    expect(focusUnit(view(null))).toBe('checkmate');
    expect(focusUnit(view(null, [pieces, patterns]))).toBe('mate-patterns');
    expect(focusUnit(view(null, []))).toBe('pieces');
  });
});

describe('unitPassedCount', () => {
  it('counts the passed lessons of a unit', () => {
    expect(unitPassedCount(pieces)).toBe(2);
    expect(unitPassedCount(checkmate)).toBe(1);
    expect(unitPassedCount(patterns)).toBe(0);
  });
});

describe('findLesson', () => {
  it('finds a lesson with its unit', () => {
    expect(findLesson(view(null), 'mate-two')).toEqual({
      unit: 'checkmate',
      lesson: checkmate.lessons[1],
    });
    expect(findLesson(view(null), 'nope')).toBeNull();
  });
});
