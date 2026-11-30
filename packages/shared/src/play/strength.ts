export const MIN_RATING = 400;
export const MAX_RATING = 2800;

export const STRENGTH_PRESETS = {
  beginner: 600,
  club: 1200,
  strong: 1800,
  master: 2400,
} as const;
export type StrengthPreset = keyof typeof STRENGTH_PRESETS;

export function clampRating(rating: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(rating)));
}
