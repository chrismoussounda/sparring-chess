import type { GameDetail } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { firstMomentPly, keyMoments } from './moments.js';
import { reviewOf } from './review.js';

const gameOf = (moves: object[]) =>
  ({
    pgn: '[White "a"]\n[Black "b"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 *\n',
    myColor: 'white',
    moves,
  }) as unknown as GameDetail;

describe('firstMomentPly', () => {
  it('picks the first blunder, then the first mistake, then the first moment', () => {
    const moves = [
      { ply: 1, classification: 'inaccuracy' },
      { ply: 2, classification: 'blunder' },
      { ply: 3, classification: 'mistake' },
      { ply: 5, classification: 'blunder' },
    ];
    const game = gameOf(moves);
    const review = reviewOf(game)!;
    expect(keyMoments(game, review).map((m) => m.ply)).toEqual([1, 3, 5]);
    expect(firstMomentPly(game, review)).toBe(5);
    const noBlunder = gameOf(moves.slice(0, 3));
    expect(firstMomentPly(noBlunder, reviewOf(noBlunder)!)).toBe(3);
    const minor = gameOf(moves.slice(0, 2));
    expect(firstMomentPly(minor, reviewOf(minor)!)).toBe(1);
    const clean = gameOf([{ ply: 1, classification: 'best' }]);
    expect(firstMomentPly(clean, reviewOf(clean)!)).toBeNull();
  });
});
