import { z } from 'zod';

/** Off, only the player's errors, every player move, or the opponent's moves too. */
export const COACH_LEVELS = ['off', 'mistakes', 'every', 'think-aloud'] as const;
export const coachLevelSchema = z.enum(COACH_LEVELS);
export type CoachLevel = z.infer<typeof coachLevelSchema>;

export const COACH_TONES = ['encouraging', 'neutral', 'strict'] as const;
export const coachToneSchema = z.enum(COACH_TONES);
export type CoachTone = z.infer<typeof coachToneSchema>;
