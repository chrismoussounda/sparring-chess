import { lineMoves, type CoverageGap } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  gapInSection,
  gapLine,
  lineSaved,
  lineText,
  movesAt,
  sectionOf,
  ideaOnLine,
  walkLine,
  startLine,
} from './tree.js';

const gap = (line: string[], kind: CoverageGap['kind'], uci?: string): CoverageGap => ({
  line,
  position: '',
  kind,
  move: uci ? { uci, san: '' } : null,
  share: 0.1,
});

describe('openings tree', () => {
  it('walks a line and stops at an illegal move', () => {
    const { steps, chess } = walkLine(['e2e4', 'e7e5', 'e1e3', 'g1f3']);
    expect(steps.map((s) => s.san)).toEqual(['e4', 'e5']);
    expect(chess.turn()).toBe('w');
  });

  it('finds the repertoire moves of a position and whether a line is saved', () => {
    const moves = lineMoves('white', ['e2e4', 'e7e5', 'g1f3'])!;
    expect(movesAt(moves, walkLine(['e2e4']).chess.fen()).map((m) => m.san)).toEqual(['e5']);
    expect(lineSaved(moves, ['e2e4', 'e7e5'])).toBe(true);
    expect(lineSaved(moves, ['e2e4', 'c7c5'])).toBe(false);
  });

  it('groups Black lines by White first move', () => {
    expect(sectionOf(['e2e4', 'c7c5'])).toBe('e4');
    expect(sectionOf(['d2d4'])).toBe('d4');
    expect(sectionOf(['c2c4'])).toBe('others');
    expect(sectionOf([])).toBe('others');
  });

  it('opens a missing reply after the reply itself', () => {
    expect(gapLine(gap(['e2e4'], 'reply', 'c7c5'))).toEqual(['e2e4', 'c7c5']);
    expect(gapLine(gap(['e2e4', 'c7c5'], 'choose'))).toEqual(['e2e4', 'c7c5']);
    expect(gapInSection(gap([], 'reply', 'c2c4'), 'black', 'others')).toBe(true);
    expect(gapInSection(gap([], 'reply', 'e2e4'), 'black', 'others')).toBe(false);
    expect(gapInSection(gap(['d2d4'], 'choose'), 'white', 'e4')).toBe(true);
  });

  it('numbers the moves of a line', () => {
    expect(lineText(['e4', 'e5', 'Nf3'])).toBe('1.e4 e5 2.Nf3');
    expect(lineText([])).toBe('');
  });
});

describe('ideaOnLine', () => {
  it('keeps the deepest idea card on the line', () => {
    const italian = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'];
    expect(ideaOnLine(italian)?.id).toBe('italian-black');
    expect(ideaOnLine([...italian, 'c2c3', 'g8f6'])?.id).toBe('giuoco-piano');
    expect(ideaOnLine(['e2e4'])).toBeUndefined();
  });
});

describe('startLine', () => {
  it('keeps the line up to its last legal move', () => {
    expect(startLine('e2e4,e7e5,g1f3')).toEqual(['e2e4', 'e7e5', 'g1f3']);
    expect(startLine('e2e4,e2e4,g1f3')).toEqual(['e2e4']);
    expect(startLine('zz')).toEqual([]);
  });
});
