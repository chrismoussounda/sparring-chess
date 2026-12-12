import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { boardSearch, boardStart } from './boardLink.js';

const BLACK_TO_MOVE = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('boardStart', () => {
  it('starts from the opening without a position', () => {
    expect(boardStart({})).toEqual({ fen: START_FEN, bad: false, orientation: 'white' });
  });

  it('starts from a valid position, seen from the side to move', () => {
    expect(boardStart({ fen: BLACK_TO_MOVE })).toEqual({
      fen: BLACK_TO_MOVE,
      bad: false,
      orientation: 'black',
    });
  });

  it('keeps the side the link asks for', () => {
    expect(boardStart({ fen: BLACK_TO_MOVE, side: 'white' }).orientation).toBe('white');
  });

  it('falls back to the opening for a position that cannot be set up', () => {
    expect(boardStart({ fen: 'not a fen' })).toEqual({
      fen: START_FEN,
      bad: true,
      orientation: 'white',
    });
    expect(boardStart({ fen: '4k3/8/8/8/8/8/8/4K2R w - - 0 1' }).bad).toBe(false);
    // The side not to move is in check.
    expect(boardStart({ fen: '4k2R/8/8/8/8/8/8/4K3 w - - 0 1' }).bad).toBe(true);
  });
});

describe('boardSearch', () => {
  it('leaves the opening position out of the link', () => {
    expect(boardSearch(START_FEN, 'black')).toEqual({});
    expect(boardSearch(BLACK_TO_MOVE)).toEqual({ fen: BLACK_TO_MOVE });
    expect(boardSearch(BLACK_TO_MOVE, 'white')).toEqual({ fen: BLACK_TO_MOVE, side: 'white' });
  });
});
