import { START_FEN, type GameDetail, type MoveReview, type MoveView } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { liveSummary, storedSummary } from './summary.js';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const move = (fen: string, classification: MoveView['classification'], drop: number) =>
  ({ fen, classification, winBefore: 50, winAfter: 50 - drop }) as MoveView;

describe('storedSummary', () => {
  const game = {
    myColor: 'black',
    accuracy: { white: 99, black: 81.4 },
    moves: [
      move(START_FEN, 'blunder', 30),
      move(AFTER_E4, 'inaccuracy', 6),
      move(START_FEN, 'mistake', 12),
      move(AFTER_E4, 'mistake', 11),
    ],
  } as unknown as GameDetail;

  it("counts only the player's moves and keeps the review's accuracy", () => {
    expect(storedSummary(game)).toEqual({
      accuracy: 81.4,
      counts: { inaccuracy: 1, mistake: 1, blunder: 0 },
    });
  });

  it('averages the moves when the game has no accuracy yet', () => {
    const summary = storedSummary({ ...game, accuracy: { white: null, black: null } });
    expect(summary?.accuracy).toBeLessThan(80);
  });

  it('is null before any move of the player', () => {
    expect(storedSummary({ ...game, moves: [move(START_FEN, 'best', 0)] })).toBeNull();
  });
});

describe('liveSummary', () => {
  it('averages the graded moves', () => {
    const reviews = [
      { ply: 2, class: 'best', accuracy: 100 },
      { ply: 4, class: 'inaccuracy', accuracy: 70 },
    ] as MoveReview[];
    expect(liveSummary(reviews)).toEqual({
      accuracy: 85,
      counts: { inaccuracy: 1, mistake: 0, blunder: 0 },
    });
    expect(liveSummary([])).toBeNull();
  });
});
