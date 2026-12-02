import { describe, expect, it } from 'vitest';
import { forcingChips, passTurn, routineSteps } from './routine.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('routineSteps', () => {
  it('drops the change step without a last move and the plan step without pieces', () => {
    expect(routineSteps({ kind: 'full' }, { pieces: ['b1'] }, false)).toEqual([
      'forcing',
      'loose',
      'plan',
      'candidates',
    ]);
    expect(
      routineSteps({ kind: 'focus', steps: ['plan', 'change'] }, { pieces: [] }, true),
    ).toEqual(['change']);
  });
});

describe('forcingChips', () => {
  it('mixes the answers with quiet moves under one prefix', () => {
    const chips = forcingChips(START, ['e4'], 'm:', () => 0.3);
    expect(chips.filter((c) => c.answer).map((c) => c.san)).toEqual(['e4']);
    expect(chips.filter((c) => !c.answer)).toHaveLength(2);
    expect(chips.every((c) => c.key === `m:${c.san}`)).toBe(true);
  });
});

describe('passTurn', () => {
  it('gives the move to the other side, or null when that side would be in check already', () => {
    expect(passTurn(START)?.split(' ')[1]).toBe('b');
    expect(passTurn('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1')).toBeNull();
  });
});
