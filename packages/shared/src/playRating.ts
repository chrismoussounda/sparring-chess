import { initialPuzzleRating, rateGame, type PuzzleRating } from './lichessPuzzles.js';

export type PlayRating = PuzzleRating;

// Engine levels are only roughly calibrated against human ratings.
export const ENGINE_DEVIATION = 100;
// A puzzle rating says less about play than games do: it seeds the estimate with wide doubt.
const SEED_DEVIATION = 250;
const SHOWN_STEP = 50;
const SCORE = { win: 1, draw: 0.5, loss: 0 } as const;

export const initialPlayRating = (puzzle: PuzzleRating | null): PlayRating =>
  puzzle
    ? {
        rating: puzzle.rating,
        deviation: Math.max(puzzle.deviation, SEED_DEVIATION),
        volatility: puzzle.volatility,
        games: 0,
      }
    : initialPuzzleRating(null);

export const ratePlayedGame = (
  player: PlayRating,
  engineRating: number,
  result: keyof typeof SCORE,
): PlayRating =>
  rateGame(player, { rating: engineRating, deviation: ENGINE_DEVIATION }, SCORE[result]);

/** "About 750": the estimate is not precise enough for more. */
export const shownEstimate = (rating: number) => Math.round(rating / SHOWN_STEP) * SHOWN_STEP;

export interface PlayEstimate {
  rating: number;
  deviation: number;
  games: number;
}
