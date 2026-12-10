import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { boardSearch, boardStart } from './boardLink.js';

const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('boardStart', () => {
  it('starts from the opening without a position', () => {
    expect(boardStart(undefined)).toEqual({ fen: START_FEN, bad: false, orientation: 'white' });
  });

  it('starts from a valid position, seen from the side to move', () => {
    expect(boardStart(BLACK_TO_MOVE)).toEqual({
      fen: BLACK_TO_MOVE,
      bad: false,
      orientation: 'black',
    });
  });

  it('falls back to the opening for a position that cannot be set up', () => {
    expect(boardStart('not a fen')).toEqual({ fen: START_FEN, bad: true, orientation: 'white' });
    // The side not to move is in check.
    expect(boardStart('4k3/8/8/8/8/8/8/4K2R w - - 0 1').bad).toBe(false);
    expect(boardStart('4k2R/8/8/8/8/8/8/4K3 w - - 0 1').bad).toBe(true);
  });
});

describe('boardSearch', () => {
  it('leaves the opening position out of the link', () => {
    expect(boardSearch(START_FEN)).toEqual({});
    expect(boardSearch(BLACK_TO_MOVE)).toEqual({ fen: BLACK_TO_MOVE });
  });
});
