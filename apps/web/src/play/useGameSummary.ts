import type { MoveReview } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { fetchGame } from '../games/api.js';
import { liveSummary, storedSummary, type MoveSummary } from './summary.js';
import { useThreeThings } from './useThreeThings.js';

export interface GameSummaryState {
  summary: MoveSummary | null;
  /** The full analysis is still running: `summary` is the coach's quick live check. */
  pending: boolean;
  /** Moves the live check graded, out of the player's moves; null once the full analysis is in. */
  graded: { done: number; total: number } | null;
}

/**
 * The end-of-game numbers. The live coach searches less deeply and can miss moves, so once the
 * stored game is analysed its numbers replace the live ones and match the game review.
 */
export function useGameSummary(
  storedId: string | null,
  reviews: readonly MoveReview[],
  playerMoves: number,
): GameSummaryState {
  const three = useThreeThings(storedId);
  const gameId = three.ready?.gameId ?? null;
  const game = useQuery({
    queryKey: ['game', gameId],
    queryFn: () => fetchGame(gameId!),
    enabled: !!gameId,
  });
  const stored = game.data ? storedSummary(game.data) : null;
  if (stored) return { summary: stored, pending: false, graded: null };
  return {
    summary: liveSummary(reviews),
    pending: three.waiting || (!!gameId && game.isPending),
    graded: { done: reviews.length, total: Math.max(playerMoves, reviews.length) },
  };
}
