import { describe, expect, it } from 'vitest';
import { openingPositions } from './positions.js';

const pgn = `[Event "Test"]
[White "a"]
[Black "b"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 1-0`;

describe('openingPositions', () => {
  it('lists the position before each move', () => {
    const positions = openingPositions(pgn);
    expect(positions).toHaveLength(5);
    expect(positions[0]).toEqual({
      ply: 1,
      position: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -',
      uci: 'e2e4',
      san: 'e4',
    });
    expect(positions[4]).toMatchObject({ ply: 5, uci: 'f1b5', san: 'Bb5' });
  });

  it('stops at the given depth and skips set-up positions', () => {
    expect(openingPositions(pgn, 2)).toHaveLength(2);
    const setUp = pgn
      .replace('[Result', '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n[Result')
      .replace('1. e4 e5 2. Nf3 Nc6 3. Bb5', '1. e4 Kd7');
    expect(openingPositions(setUp)).toEqual([]);
  });
});
