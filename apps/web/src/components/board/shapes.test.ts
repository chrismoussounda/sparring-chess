import type { AnalysisLine } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { candidateArrows } from './shapes.js';

const line = (multipv: number, pv: string[]): AnalysisLine => ({
  multipv,
  depth: 16,
  score: { cp: 0 },
  pv,
});

describe('candidateArrows', () => {
  it('draws the best three moves from the most solid to the faintest', () => {
    const lines = [1, 2, 3, 4].map((n) => line(n, [['e2e4', 'd2d4', 'g1f3', 'c2c4'][n - 1]!]));
    expect(candidateArrows(lines)).toEqual([
      { orig: 'e2', dest: 'e4', brush: 'candidate0' },
      { orig: 'd2', dest: 'd4', brush: 'candidate1' },
      { orig: 'g1', dest: 'f3', brush: 'candidate2' },
    ]);
  });

  it('skips lines without a move and draws a repeated move once', () => {
    const lines = [line(1, ['e7e8q']), line(2, []), line(3, ['e7e8q', 'a1a2'])];
    expect(candidateArrows(lines)).toEqual([{ orig: 'e7', dest: 'e8', brush: 'candidate0' }]);
  });
});
