import type { GameDetail, MoveView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { whiteCurve } from './graph.js';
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
