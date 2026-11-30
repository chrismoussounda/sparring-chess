import type { Score } from './types.js';

export function scoreToCp(score: Score): number {
  if ('cp' in score) return score.cp;
  return score.mate > 0 ? 10_000 - score.mate : -10_000 - score.mate;
}
