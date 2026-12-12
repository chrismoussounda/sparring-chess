import { describe, expect, it } from 'vitest';
import { exploredFen, lineOf, playOn, sanLine, tryMove, type Exploration } from './explore.js';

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

describe('sanLine', () => {
  it('plays SAN moves and stops at an illegal one', () => {
    const line = sanLine(START, ['e4', 'e5', 'e5', 'Nf3']);
    expect(line.map((m) => [m.san, m.uci])).toEqual([
      ['e4', 'e2e4'],
      ['e5', 'e7e5'],
    ]);
    expect(line[1]?.fenAfter).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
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

describe('tryMove', () => {
  it('starts a try line from the position shown', () => {
    const next = tryMove(null, START, 'd2d4')!;
    expect(next).toMatchObject({ kind: 'try', startFen: START, index: 1 });
    expect(next.moves.map((m) => m.san)).toEqual(['d4']);
  });

  it('leaves an engine line for a try line from the move on screen', () => {
    const best: Exploration = {
      kind: 'best',
      startFen: START,
      moves: lineOf(START, ['e2e4', 'e7e5']),
      index: 1,
    };
    const next = tryMove(best, exploredFen(best), 'c7c5')!;
    expect(next.kind).toBe('try');
    expect(next.startFen).toBe(best.moves[0]!.fenAfter);
    expect(next.moves.map((m) => m.san)).toEqual(['c5']);
  });

  it('carries on a try line and refuses an illegal move', () => {
    const first = tryMove(null, START, 'e2e4')!;
    const second = tryMove(first, exploredFen(first), 'e7e5')!;
    expect(second.moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(second.startFen).toBe(START);
    expect(tryMove(second, exploredFen(second), 'e2e4')).toBeNull();
  });
});
