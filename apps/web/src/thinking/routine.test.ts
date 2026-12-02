import { describe, expect, it } from 'vitest';
import { forcingChips, needsBlunderCheck, passTurn, routineAt, routineSteps } from './routine.js';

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

describe('routineAt', () => {
  it('returns the position after the moves and the move that led to it', () => {
    const { fen, last } = routineAt(START, ['e2e4', 'e7e5', 'g1f3'], 2);
    expect(fen).toBe('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    expect(last).toEqual({
      fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      uci: 'e7e5',
    });
  });

  it('has no last move at the start', () => {
    expect(routineAt(START, ['e2e4'], 0)).toEqual({ fen: START, last: null });
  });
});

describe('needsBlunderCheck', () => {
  it('skips a move that ends the game', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
    expect(needsBlunderCheck(fen, 'd8h4')).toBe(false);
    expect(needsBlunderCheck(fen, 'g8f6')).toBe(true);
  });
});
