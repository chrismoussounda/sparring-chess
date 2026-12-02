import { z } from 'zod';

export const SUGGESTION_KINDS = ['principle', 'tactical', 'engine-only'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];
export const DIFFICULTIES = ['easy', 'medium', 'advanced'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const PRINCIPLES = [
  'castle',
  'develop',
  'centre',
  'open-file',
  'save-piece',
  'attack-loose',
] as const;
export type Principle = (typeof PRINCIPLES)[number];

/** A near-best move as the player sees it. */
export const suggestionSchema = z.object({
  uci: z.string(),
  san: z.string(),
  kind: z.enum(SUGGESTION_KINDS),
  principle: z.enum(PRINCIPLES).optional(),
  difficulty: z.enum(DIFFICULTIES).optional(),
});
export type Suggestion = z.infer<typeof suggestionSchema>;
