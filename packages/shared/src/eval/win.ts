import { scoreToCp } from '../uci/score.js';
import type { Score } from '../uci/types.js';

/** Lichess caps evaluations at ten pawns before turning them into winning chances; a mate counts as the cap. */
export const CP_CEILING = 1000;

export function winPercentFromCp(cp: number): number {
  const capped = Math.max(-CP_CEILING, Math.min(CP_CEILING, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * capped)) - 1);
}

/** Win chance in percent for the side the score is given for. */
export function winPercent(score: Score): number {
  if ('mate' in score) return winPercentFromCp(score.mate > 0 ? CP_CEILING : -CP_CEILING);
  return winPercentFromCp(scoreToCp(score));
}

export function negateScore(score: Score): Score {
  return 'cp' in score ? { cp: -score.cp } : { mate: -score.mate };
}
