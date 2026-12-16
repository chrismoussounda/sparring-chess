import type { MoveClass, MoveReview, Side } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { fetchGame } from '../games/api.js';
import { liveCurve, whiteCurve } from '../games/graph.js';
import { reviewOf } from '../games/review.js';
import { markReviewed } from '../training/api.js';
import { liveSummary, storedSummary, type MoveSummary } from './summary.js';
import { useThreeThings } from './useThreeThings.js';

export interface GameSummaryState {
  summary: MoveSummary | null;
  /** The full analysis is still running: `summary` is the coach's quick live check. */
  pending: boolean;
  /** Moves the live check graded, out of the player's moves; null once the full analysis is in. */
  graded: { done: number; total: number } | null;
  /** White's chances over the moves played here, index 0 being the position the game started from. */
  graph: { curve: number[]; grades: Record<number, MoveClass> } | null;
}

/** Where the moves played here start: after any setup moves of a jump. */
export interface PlayedSpan {
  from: number;
  plies: number;
  first: Side;
}

/**
 * The end-of-game numbers. The live coach searches less deeply and can miss moves, so once the
 * stored game is analysed its numbers replace the live ones and match the game review.
 */
export function useGameSummary(
  storedId: string | null,
  reviews: readonly MoveReview[],
  playerMoves: number,
  span: PlayedSpan | null,
): GameSummaryState {
  const three = useThreeThings(storedId);
  const gameId = three.ready?.gameId ?? null;
  const game = useQuery({
    queryKey: ['game', gameId],
    queryFn: () => fetchGame(gameId!),
    enabled: !!gameId,
  });
  const analysed = game.data?.analysisStatus === 'done';
  useEffect(() => {
    // The game-over screen is the review of a game played here: the plan should not offer it again.
    if (gameId && analysed) markReviewed(gameId).catch(() => undefined);
  }, [gameId, analysed]);
  const stored = game.data ? storedSummary(game.data) : null;
  const review = game.data && reviewOf(game.data);
  const live =
    span && reviews.length > 0
      ? {
          curve: liveCurve(reviews, span.from, span.plies, span.first),
          grades: Object.fromEntries(reviews.map((r) => [r.ply - span.from, r.class])),
        }
      : null;
  if (stored)
    return {
      summary: stored,
      pending: false,
      graded: null,
      graph: review
        ? {
            curve: whiteCurve(game.data!.moves, review),
            grades: Object.fromEntries(game.data!.moves.map((m) => [m.ply, m.classification])),
          }
        : live,
    };
  return {
    graph: live,
    summary: liveSummary(reviews),
    pending: three.waiting || (!!gameId && game.isPending),
    graded: { done: reviews.length, total: Math.max(playerMoves, reviews.length) },
  };
}
