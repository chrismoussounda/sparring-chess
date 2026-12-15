import { describe, expect, it } from 'vitest';
import { numberedSans, numberedTokens } from './numbered.js';

describe('numberedSans', () => {
  it('numbers a line that starts with White', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(numberedSans(fen, ['Bc4', 'Bc5', 'c3', 'Nf6'])).toBe('3. Bc4 Bc5 4. c3 Nf6');
  });

  it('gives Black the first move an ellipsis', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    expect(numberedSans(fen, ['Bc5', 'c3', 'Nf6'])).toBe('3... Bc5 4. c3 Nf6');
  });

  it('starts from move 1 when the position has no counters', () => {
    expect(numberedSans('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -', ['e4', 'e5'])).toBe(
      '1. e4 e5',
    );
  });
});

describe('numberedTokens', () => {
  it('keeps one token per move, numbers attached', () => {
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    expect(numberedTokens(fen, ['Bc5', 'c3', 'Nf6'])).toEqual(['3... Bc5', '4. c3', 'Nf6']);
  });
});
