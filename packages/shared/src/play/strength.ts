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

/** Whether the opponent hands the player chances: shown at the end, or with a cue as they come. */
export const OPPORTUNITY_MODES = ['off', 'on', 'hint'] as const;
export type OpportunityMode = (typeof OPPORTUNITY_MODES)[number];
/** At the beginner level the gifts may be outright blunders. */
export const OPPORTUNITY_LEVELS = ['beginner', 'normal'] as const;
export type OpportunityLevel = (typeof OPPORTUNITY_LEVELS)[number];

export type StrengthPreset = keyof typeof STRENGTH_PRESETS;

export function clampRating(rating: number): number {
  return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(rating)));
}
