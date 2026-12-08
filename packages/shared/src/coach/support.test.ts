import { describe, expect, it } from 'vitest';
import { coachSupportAfter } from './support.js';

describe('coachSupportAfter', () => {
  it('steps down after three calm games in a row', () => {
    expect(coachSupportAfter(3, [1, 0, 1])).toBe(2);
    expect(coachSupportAfter(1, [0, 0, 0, 5])).toBe(0);
    expect(coachSupportAfter(3, [0, 0])).toBe(3);
    expect(coachSupportAfter(3, [0, 2, 0])).toBe(3);
  });

  it('steps back up after a rough game, up to full support', () => {
    expect(coachSupportAfter(1, [3, 0, 0])).toBe(2);
    expect(coachSupportAfter(3, [6])).toBe(3);
  });

  it('keeps warnings off once they are off', () => {
    expect(coachSupportAfter(0, [5, 5, 5])).toBe(0);
  });
});
