import type { PlayerRatingRow } from '@sparring/db';
import { TIME_CLASSES, toLichess } from '@sparring/shared';

/** The player's rating on the Lichess scale, which Maia and the explorer use. */
export function lichessRating(row: PlayerRatingRow | null): number | null {
  if (!row) return null;
  if (row.source === 'lichess') return row.rating;
  return toLichess(row.rating, TIME_CLASSES.find((c) => c === row.timeClass) ?? null);
}
