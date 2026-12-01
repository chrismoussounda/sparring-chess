import { describe, expect, it } from 'vitest';
import { exploredFen, lineOf, playOn, type Exploration } from './explore.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('lineOf', () => {
  it('plays an engine line in SAN and stops at an illegal move', () => {
    const line = lineOf(START, ['e2e4', 'e7e5', 'e4e5', 'g1f3']);
    expect(line.map((m) => m.san)).toEqual(['e4', 'e5']);
  });

  it('keeps promotions', () => {
    const [move] = lineOf('8/P7/8/8/8/8/8/k6K w - - 0 1', ['a7a8n']);
    expect(move?.san).toBe('a8=N');
  });
});

describe('playOn', () => {
  const line: Exploration = {
    kind: 'best',
    startFen: START,
    moves: lineOf(START, ['e2e4', 'e7e5', 'g1f3']),
    index: 1,
  };

  it('shows the position after the moves on screen', () => {
    expect(exploredFen({ ...line, index: 0 })).toBe(START);
    expect(exploredFen(line)).toBe(line.moves[0]!.fenAfter);
  });

  it('replaces what followed the move on screen', () => {
    const next = playOn(line, 'c7c5')!;
    expect(next.moves.map((m) => m.san)).toEqual(['e4', 'c5']);
    expect(next.index).toBe(2);
    expect(playOn(line, 'e2e4')).toBeNull();
  });
});
