import { describe, expect, it } from 'vitest';
import { scoreToCp } from './score.js';

describe('scoreToCp', () => {
  it('ranks mates above any centipawn score, sooner mates higher', () => {
    expect(scoreToCp({ mate: 1 })).toBeGreaterThan(scoreToCp({ mate: 3 }));
    expect(scoreToCp({ mate: 3 })).toBeGreaterThan(scoreToCp({ cp: 2000 }));
    expect(scoreToCp({ mate: -1 })).toBeLessThan(scoreToCp({ mate: -3 }));
    expect(scoreToCp({ mate: -3 })).toBeLessThan(scoreToCp({ cp: -2000 }));
  });
});
