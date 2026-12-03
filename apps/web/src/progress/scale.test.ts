import { describe, expect, it } from 'vitest';
import { nearest, niceTicks } from './scale.js';

describe('niceTicks', () => {
  it('covers the range with round steps', () => {
    expect(niceTicks(619, 1062)).toEqual([600, 800, 1000, 1200]);
    expect(niceTicks(0, 1.3)).toEqual([0, 0.5, 1, 1.5]);
    expect(niceTicks(52, 91)).toEqual([50, 60, 70, 80, 90, 100]);
  });

  it('widens a flat range', () => {
    expect(niceTicks(0, 0)).toEqual([-1, -0.5, 0, 0.5, 1]);
  });
});

describe('nearest', () => {
  it('finds the closest value', () => {
    expect(nearest([0, 10, 20], 4)).toBe(0);
    expect(nearest([0, 10, 20], 6)).toBe(1);
    expect(nearest([0, 10, 20], 99)).toBe(2);
    expect(nearest([5], -3)).toBe(0);
  });
});
