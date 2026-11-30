import { describe, expect, it } from 'vitest';
import { hintsAt, initialHints, nextHint } from './hintCounter.js';

describe('hint counter', () => {
  it('climbs three levels on one position and counts each step', () => {
    let counter = initialHints;
    for (let i = 0; i < 4; i++) counter = nextHint(counter, 'g1', 10);
    expect(counter).toMatchObject({ level: 3, used: 3 });
  });

  it('resets the level after a move and everything in a new game', () => {
    const counter = nextHint(nextHint(initialHints, 'g1', 10), 'g1', 10);
    expect(hintsAt(counter, 'g1', 12)).toMatchObject({ level: 0, used: 2 });
    expect(nextHint(counter, 'g1', 12)).toMatchObject({ level: 1, used: 3 });
    expect(hintsAt(counter, 'g2', 10)).toMatchObject({ level: 0, used: 0 });
  });
});
