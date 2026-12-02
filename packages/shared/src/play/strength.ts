export const MIN_RATING = 400;
export const MAX_RATING = 2800;

export const STRENGTH_PRESETS = {
  beginner: 600,
  club: 1200,
  strong: 1800,
  master: 2400,
} as const;
/** human: Maia-3 at the rating; limited: Stockfish held to the rating; full: Stockfish at full strength. */
export const PERSONALITIES = ['human', 'limited', 'full'] as const;
export type Personality = (typeof PERSONALITIES)[number];

export type StrengthPreset = keyof typeof STRENGTH_PRESETS;

export function clampRating(rating: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(rating)));
}
