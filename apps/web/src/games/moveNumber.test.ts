import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { moveLabel } from './moveNumber.js';

const moves = [{ san: 'e4' }, { san: 'e5' }, { san: 'Nf3' }];
const upper = (s: string) => s.toUpperCase();

describe('moveLabel', () => {
  it('numbers white and black moves from the start', () => {
    expect(moveLabel(moves, 1, START_FEN, upper)).toBe('1. E4');
    expect(moveLabel(moves, 2, START_FEN, upper)).toBe('1… E5');
    expect(moveLabel(moves, 3, START_FEN, upper)).toBe('2. NF3');
  });

  it('counts from the position when black moves first', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 7';
    expect(moveLabel(moves, 1, fen, (s) => s)).toBe('7… e4');
    expect(moveLabel(moves, 2, fen, (s) => s)).toBe('8. e5');
  });

  it('is empty past the last move', () => {
    expect(moveLabel(moves, 4, START_FEN, (s) => s)).toBe('');
  });
});
