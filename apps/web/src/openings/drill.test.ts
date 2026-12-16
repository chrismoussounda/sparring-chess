import type { DrillLine, DrillMove } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { boardMoves, isTarget, moveKey, shownMoves, stepAt } from './drill.js';

const move = (uci: string, own: boolean, status: DrillMove['status']): DrillMove => ({
  position: `p-${uci}`,
  uci,
  san: uci,
  own,
  status,
});

const line: DrillLine = {
  weight: 1,
  moves: [move('e2e4', true, 'later'), move('e7e5', false, null), move('g1f3', true, 'due')],
};

describe('drill steps', () => {
  it('plays known moves and asks the cards of the mode', () => {
    const done = new Set<string>();
    expect(stepAt(line, 0, 'review', done)).toBe('auto');
    expect(stepAt(line, 1, 'review', done)).toBe('auto');
    expect(stepAt(line, 2, 'review', done)).toBe('ask');
    expect(stepAt(line, 3, 'review', done)).toBe('end');
    expect(isTarget(line.moves[2]!, 'learn', done)).toBe(false);
  });

  it('ends the line once its cards were answered earlier in the session', () => {
    const done = new Set([moveKey(line.moves[2]!)]);
    expect(stepAt(line, 0, 'review', done)).toBe('end');
  });

  it('asks only the fixes in the fixes mode, new or due', () => {
    const habit = { uci: 'f1e2', san: 'Be2' };
    const fixLine: DrillLine = {
      weight: 1,
      moves: [
        move('e2e4', true, null),
        move('e7e5', false, null),
        { ...move('g1f3', true, 'new'), habit },
      ],
    };
    const done = new Set<string>();
    expect(stepAt(fixLine, 0, 'fixes', done)).toBe('auto');
    expect(stepAt(fixLine, 2, 'fixes', done)).toBe('ask');
    expect(isTarget({ ...fixLine.moves[2]!, status: 'due' }, 'fixes', done)).toBe(true);
    expect(isTarget({ ...fixLine.moves[2]!, status: 'later' }, 'fixes', done)).toBe(false);
    expect(isTarget(line.moves[2]!, 'fixes', done)).toBe(false);
  });
});

describe('follow-up fix', () => {
  const own = { ...move('f1c4', true, 'due'), fix: { uci: 'b1c3', san: 'b1c3' } };
  const fix: DrillMove = {
    ...move('b1c3', true, 'due'),
    position: own.position,
    habit: { uci: 'f1c4', san: 'f1c4' },
    followUp: true,
  };
  const withFix: DrillLine = {
    weight: 1,
    moves: [move('e2e4', true, null), own, fix, move('g8f6', false, null)],
  };

  it('asks the own move, then the fix from the same position', () => {
    const done = new Set<string>();
    expect(stepAt(withFix, 1, 'review', done)).toBe('ask');
    expect(stepAt(withFix, 2, 'review', done)).toBe('ask');
    expect(boardMoves(withFix, 1)).toEqual(['e2e4']);
    expect(boardMoves(withFix, 2)).toEqual(['e2e4']);
    expect(boardMoves(withFix, 3)).toEqual(['e2e4', 'f1c4']);
    expect(shownMoves(withFix, 3)).toEqual([withFix.moves[0], own]);
  });
});
