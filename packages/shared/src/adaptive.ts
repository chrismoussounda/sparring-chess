import { z } from 'zod';
import { MAX_RATING, MIN_RATING } from './play/strength.js';

export const ADAPTIVE_STEP = 50;
/** Wins (or losses) in a row that move the level one step. */
export const ADAPTIVE_RUN = 2;
export const ADAPTIVE_START = MIN_RATING;

export interface AdaptiveLevel {
  rating: number;
  wins: number;
  losses: number;
  /** Positive: wins in a row; negative: losses in a row. */
  streak: number;
}

export const newAdaptiveLevel = (rating = ADAPTIVE_START): AdaptiveLevel => ({
  rating: adaptiveRating(rating),
  wins: 0,
  losses: 0,
  streak: 0,
});

/** Levels move in whole steps, so a level set by hand is rounded to one too. */
export const adaptiveRating = (rating: number) =>
  Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(rating / ADAPTIVE_STEP) * ADAPTIVE_STEP));

/** The level after a finished game; it only changes between games. */
export function nextAdaptiveLevel(
  level: AdaptiveLevel,
  result: 'win' | 'draw' | 'loss',
): AdaptiveLevel {
  if (result === 'draw') return { ...level, streak: 0 };
  const win = result === 'win';
  const streak = win ? Math.max(level.streak, 0) + 1 : Math.min(level.streak, 0) - 1;
  const counts = win
    ? { wins: level.wins + 1, losses: level.losses }
    : { wins: level.wins, losses: level.losses + 1 };
  if (Math.abs(streak) < ADAPTIVE_RUN) return { ...level, ...counts, streak };
  return {
    ...counts,
    rating: adaptiveRating(level.rating + (win ? ADAPTIVE_STEP : -ADAPTIVE_STEP)),
    streak: 0,
  };
}

export const adaptiveLevelSchema = z.object({
  rating: z.number().int(),
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  streak: z.number().int(),
});
export type AdaptiveView = z.infer<typeof adaptiveLevelSchema>;

export const setAdaptiveSchema = z.object({
  rating: z.number().int().min(MIN_RATING).max(MAX_RATING),
});
