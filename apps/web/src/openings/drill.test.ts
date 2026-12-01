import type { DrillLine, DrillMove } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { isTarget, moveKey, stepAt } from './drill.js';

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
});
