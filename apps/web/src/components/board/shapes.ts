import type { DrawBrush, DrawBrushes, DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { AnalysisLine } from '@sparring/shared';

export const circle = (square: string, brush: string): DrawShape => ({
  orig: square as Key,
  brush,
});

export const arrow = (uci: string, brush: string): DrawShape => ({
  orig: uci.slice(0, 2) as Key,
  dest: uci.slice(2, 4) as Key,
  brush,
});

export const CANDIDATE_BRUSHES = ['candidate0', 'candidate1', 'candidate2'] as const;

// Chessground merges these into its own brushes, so the defaults stay.
export const candidateBrushes = Object.fromEntries(
  CANDIDATE_BRUSHES.map((key, i) => [
    key,
    { key, color: '#15781B', opacity: [0.95, 0.6, 0.35][i]!, lineWidth: 10 } satisfies DrawBrush,
  ]),
) as unknown as DrawBrushes;

/** The engine's best moves as arrows, the strongest the most solid; a move twice keeps its best. */
export function candidateArrows(lines: readonly AnalysisLine[]): DrawShape[] {
  const moves = [...new Set(lines.flatMap((line) => line.pv.slice(0, 1)))];
  return moves
    .slice(0, CANDIDATE_BRUSHES.length)
    .map((uci, i) => arrow(uci, CANDIDATE_BRUSHES[i]!));
}
