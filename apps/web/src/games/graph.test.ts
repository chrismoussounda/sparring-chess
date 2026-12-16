import type { GameDetail, MoveReview, MoveView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { liveCurve, whiteCurve } from './graph.js';
import { reviewOf } from './review.js';

const move = (ply: number, winBefore: number, winAfter: number) =>
  ({ ply, winBefore, winAfter }) as MoveView;

describe('whiteCurve', () => {
  it("turns each mover's chances into White's and keeps the last value over gaps", () => {
    const moves = [move(1, 52, 45), move(2, 55, 60), move(4, 99, 100)];
    const review = reviewOf({
      pgn: '[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n',
      moves,
    } as unknown as GameDetail)!;
    expect(whiteCurve(moves, review)).toEqual([52, 45, 40, 40, 0]);
  });
});

const review = (ply: number, winBefore: number, winAfter: number) =>
  ({ ply, winBefore, winAfter }) as MoveReview;

describe('liveCurve', () => {
  it("reads the opponent's moves from the player's next review", () => {
    // Black's moves 2 and 4 are reviewed; the curve starts at the position before ply 1.
    const reviews = [review(2, 50, 40), review(4, 30, 90)];
    expect(liveCurve(reviews, 0, 4, 'white')).toEqual([50, 50, 60, 70, 10]);
  });

  it('starts after the setup moves of a jump', () => {
    expect(liveCurve([review(7, 80, 20)], 6, 2, 'black')).toEqual([20, 80, 80]);
  });
});
