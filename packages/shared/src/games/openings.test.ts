import { describe, expect, it } from 'vitest';
import { openingOf } from './openings.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('openingOf', () => {
  it('names the deepest known position, with its punctuation', () => {
    expect(openingOf(START, ['e2e4', 'e7e5', 'g1f3'])).toEqual({
      eco: 'C40',
      name: "King's Knight Opening",
    });
    expect(openingOf(START, ['e2e4', 'c7c6', 'd2d4', 'd7d5', 'e4d5', 'c6d5'])).toEqual({
      eco: 'B13',
      name: 'Caro-Kann Defense: Exchange Variation',
    });
  });

  it('keeps the last name found once the moves leave the book', () => {
    expect(openingOf(START, ['e2e4', 'e7e5', 'g1f3', 'a7a6', 'a2a3', 'h7h6'])?.name).toBe(
      "King's Knight Opening",
    );
  });

  it('names the same position reached by another move order', () => {
    expect(openingOf(START, ['g1f3', 'b8c6', 'e2e4', 'e7e5'])).toEqual(
      openingOf(START, ['e2e4', 'e7e5', 'g1f3', 'b8c6']),
    );
  });

  it('names nothing from another start position or an illegal move', () => {
    expect(openingOf('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['e1e2'])).toBeNull();
    expect(openingOf(START, ['e2e5'])).toBeNull();
  });
});
