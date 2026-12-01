import { describe, expect, it } from 'vitest';
import { baseTimeMs, incrementMs, inTimeTrouble } from './clock.js';

describe('baseTimeMs', () => {
  it('reads the starting time of live games only', () => {
    expect(baseTimeMs('180+2')).toBe(180_000);
    expect(baseTimeMs('600')).toBe(600_000);
    expect(baseTimeMs('1/86400')).toBeNull();
    expect(baseTimeMs('-')).toBeNull();
    expect(baseTimeMs(null)).toBeNull();
  });
});

describe('incrementMs', () => {
  it('reads the increment, or none', () => {
    expect(incrementMs('180+2')).toBe(2000);
    expect(incrementMs('600')).toBe(0);
    expect(incrementMs('1/86400')).toBe(0);
  });
});

describe('inTimeTrouble', () => {
  it('is under a tenth of the starting time', () => {
    expect(inTimeTrouble(17_000, 180_000)).toBe(true);
    expect(inTimeTrouble(18_000, 180_000)).toBe(false);
    expect(inTimeTrouble(1000, null)).toBe(false);
    expect(inTimeTrouble(null, 180_000)).toBe(false);
  });
});
