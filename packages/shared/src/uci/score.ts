import type { Score } from './types.js';

// Stockfish reports a tablebase win as `cp 20000` minus the plies to reach it. Kept as is, it
// would rank above a forced mate (about 10000 here), so it moves just below the mates, and
// above any search score (Stockfish's own stay under ~8900).
const STOCKFISH_TABLEBASE_CP = 20_000;
const MAX_PLY = 246;
const TABLEBASE_CP = 9_500;
const TABLEBASE_FLOOR = 9_000;

export function fromEngineCp(cp: number): number {
  const size = Math.abs(cp);
  if (size < STOCKFISH_TABLEBASE_CP - MAX_PLY) return cp;
  return Math.sign(cp) * (TABLEBASE_CP - (STOCKFISH_TABLEBASE_CP - size));
}

/** A won or lost position known from the endgame tablebases rather than searched. */
export function isTablebaseScore(score: Score): boolean {
  return 'cp' in score && Math.abs(score.cp) >= TABLEBASE_FLOOR;
}

export function scoreToCp(score: Score): number {
  if ('cp' in score) return score.cp;
  return score.mate > 0 ? 10_000 - score.mate : -10_000 - score.mate;
}
