import { describe, expect, it } from 'vitest';
import { fromEngineCp, isTablebaseScore, scoreToCp } from './score.js';

describe('scoreToCp', () => {
  it('ranks mates above any centipawn score, sooner mates higher', () => {
    expect(scoreToCp({ mate: 1 })).toBeGreaterThan(scoreToCp({ mate: 3 }));
    expect(scoreToCp({ mate: 3 })).toBeGreaterThan(scoreToCp({ cp: 2000 }));
    expect(scoreToCp({ mate: -1 })).toBeLessThan(scoreToCp({ mate: -3 }));
    expect(scoreToCp({ mate: -3 })).toBeLessThan(scoreToCp({ cp: -2000 }));
  });
});

describe('fromEngineCp', () => {
  it('keeps search scores', () => {
    expect(fromEngineCp(35)).toBe(35);
    expect(fromEngineCp(-8800)).toBe(-8800);
  });

  it('ranks tablebase wins between search scores and the longest mates, nearer wins higher', () => {
    const near = fromEngineCp(19_998);
    const far = fromEngineCp(19_760);
    expect(near).toBeGreaterThan(far);
    expect(far).toBeGreaterThan(8900);
    expect(near).toBeLessThan(scoreToCp({ mate: 240 }));
    expect(fromEngineCp(-19_998)).toBe(-near);
  });
});

describe('isTablebaseScore', () => {
  it('tells tablebase results from search scores and mates', () => {
    expect(isTablebaseScore({ cp: fromEngineCp(20_000) })).toBe(true);
    expect(isTablebaseScore({ cp: fromEngineCp(-19_900) })).toBe(true);
    expect(isTablebaseScore({ cp: 8800 })).toBe(false);
    expect(isTablebaseScore({ mate: 3 })).toBe(false);
  });
});
