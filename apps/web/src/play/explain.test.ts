import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { explainLine } from './explain.js';

describe('explainLine', () => {
  it('shows the blunder, then the line', () => {
    const line = explainLine(START_FEN, {
      before: ['e2e4', 'd7d5'],
      ply: 2,
      uci: 'd1g4',
      line: ['c8g4'],
      wins: 'q',
    });
    expect(line?.move).toBe('Qg4');
    expect(line?.reply).toBe('Bxg4');
    expect(line?.frames.map((f) => f.lastMove)).toEqual([
      ['d1', 'g4'],
      ['c8', 'g4'],
    ]);
  });

  it('marks a check and gives up on moves that do not fit', () => {
    const mate = explainLine(START_FEN, {
      before: ['f2f3', 'e7e5'],
      ply: 2,
      uci: 'g2g4',
      line: ['d8h4'],
      wins: 'mate',
    });
    expect(mate?.frames.at(-1)?.check).toBe(true);
    expect(
      explainLine(START_FEN, { before: [], ply: 0, uci: 'e2e5', line: ['e7e5'], wins: null }),
    ).toBeNull();
  });
});
