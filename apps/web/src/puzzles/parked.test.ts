import type { PuzzleView } from '@sparring/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { parkPuzzle, parkedPuzzle, unparkPuzzle } from './parked.js';

const entry = {
  username: 'ana',
  focus: null,
  search: {},
  puzzle: { id: 'p1' } as PuzzleView,
  resume: {
    state: { fen: '8/8/8/8/8/8/8/8 w - - 0 1', index: 2, outcome: 'solved' as const },
    tries: 0,
  },
};

afterEach(unparkPuzzle);

describe('parked puzzle', () => {
  it('gives the puzzle back only to the same player and puzzles filter', () => {
    parkPuzzle(entry);
    expect(parkedPuzzle({ username: 'ana', focus: null })).toBe(entry);
    expect(parkedPuzzle()).toBe(entry);
    expect(parkedPuzzle({ username: 'bob', focus: null })).toBeNull();
    expect(parkedPuzzle({ username: 'ana', focus: 'theme|fork' })).toBeNull();
  });

  it('forgets it once the player moves on', () => {
    parkPuzzle(entry);
    unparkPuzzle();
    expect(parkedPuzzle()).toBeNull();
  });
});
