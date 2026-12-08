import { z } from 'zod';

/** How much the beginner coach warns before a blunder: 3 about any lost material, 0 never. */
export const COACH_SUPPORT_MAX = 3;
export const coachSupportSchema = z.number().int().min(0).max(COACH_SUPPORT_MAX);

/** Games in a row with few warnings before the support steps down. */
const CALM_GAMES = 3;
const CALM_WARNINGS = 1;
const ROUGH_WARNINGS = 3;

/**
 * The support after a game, from the warnings of the games played since it last changed, newest
 * first. Off stays off: only the player turns it back on.
 */
export function coachSupportAfter(support: number, warnings: readonly number[]): number {
  if (support === 0) return 0;
  if ((warnings[0] ?? 0) >= ROUGH_WARNINGS) return Math.min(support + 1, COACH_SUPPORT_MAX);
  const calm = warnings.slice(0, CALM_GAMES);
  if (calm.length === CALM_GAMES && calm.every((w) => w <= CALM_WARNINGS)) return support - 1;
  return support;
}
