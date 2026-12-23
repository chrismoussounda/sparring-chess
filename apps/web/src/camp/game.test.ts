import type { CampTurn } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { branchMoves, movesAfter, retry, type CampStep } from './game.js';

const turn = (reply: string | null): CampTurn => ({
  judged: null,
  reply: reply ? { uci: reply, san: reply, text: '' } : null,
  branches: [],
  brief: { structure: null, lines: [] },
  over: false,
});

describe('camp game', () => {
  it('adds the reply to the moves sent', () => {
    expect(movesAfter(turn('e7e5'), ['e2e4'])).toEqual(['e2e4', 'e7e5']);
    expect(movesAfter(turn(null), [])).toEqual([]);
    expect(movesAfter(turn('c7c5'), ['e2e4', 'c7c5'])).toEqual(['e2e4', 'c7c5']);
  });

  it('goes back one position but keeps the first', () => {
    const steps: CampStep[] = [
      { moves: [], turn: turn(null) },
      { moves: ['e2e4', 'e7e5'], turn: turn('e7e5') },
    ];
    expect(retry(steps)).toEqual([steps[0]]);
    expect(retry([steps[0]!])).toEqual([steps[0]]);
  });

  it('swaps the reply for a branch', () => {
    expect(branchMoves({ moves: ['e2e4', 'e7e5'], turn: turn('e7e5') }, 'c7c5')).toEqual([
      'e2e4',
      'c7c5',
    ]);
  });
});
