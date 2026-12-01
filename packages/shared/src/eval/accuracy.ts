import type { Side } from '../chess/game.js';
import { winPercentFromCp } from './win.js';

/** Lichess's move accuracy from the mover's win chances before and after the move. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const raw =
    103.1668100711649 * Math.exp(-0.04354415386753951 * (winBefore - winAfter)) - 3.166924740191411;
  // Lichess adds one point for the uncertainty of the analysis.
  return Math.max(0, Math.min(100, raw + 1));
}

function standardDeviation(values: number[]): number {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

function weightedMean(pairs: { value: number; weight: number }[]): number | null {
  const total = pairs.reduce((sum, p) => sum + p.weight, 0);
  if (total === 0) return null;
  return pairs.reduce((sum, p) => sum + p.value * p.weight, 0) / total;
}

function harmonicMean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.length / values.reduce((sum, v) => sum + 1 / Math.max(1, v), 0);
}

export type GameAccuracy = Record<Side, number | null>;

/**
 * Lichess's game accuracy: per-move accuracies weighted by how sharp the position was around them
 * (standard deviation of win chances over a sliding window), averaged with their harmonic mean.
 *
 * @param whiteCps evaluation in centipawns from White's side after each move, mates mapped to big values
 */
export function gameAccuracy(
  whiteCps: readonly number[],
  firstMover: Side = 'white',
): GameAccuracy {
  const wins = [15, ...whiteCps].map(winPercentFromCp);
  const accuracy: GameAccuracy = { white: null, black: null };
  if (whiteCps.length === 0) return accuracy;

  const windowSize = Math.max(2, Math.min(8, Math.floor(whiteCps.length / 10)));
  const windows: number[][] = [];
  for (let i = 0; i < Math.min(windowSize, wins.length) - 2; i++)
    windows.push(wins.slice(0, windowSize));
  for (let i = 0; i + windowSize <= wins.length; i++) windows.push(wins.slice(i, i + windowSize));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, standardDeviation(w))));

  const perSide: Record<Side, { value: number; weight: number }[]> = { white: [], black: [] };
  for (let i = 0; i + 1 < wins.length; i++) {
    const weight = weights[i];
    if (weight === undefined) break;
    const mover: Side = (i % 2 === 0) === (firstMover === 'white') ? 'white' : 'black';
    const before = wins[i] as number;
    const after = wins[i + 1] as number;
    const value =
      mover === 'white' ? moveAccuracy(before, after) : moveAccuracy(100 - before, 100 - after);
    perSide[mover].push({ value, weight });
  }

  for (const side of ['white', 'black'] as const) {
    const weighted = weightedMean(perSide[side]);
    const harmonic = harmonicMean(perSide[side].map((p) => p.value));
    if (weighted !== null && harmonic !== null) accuracy[side] = (weighted + harmonic) / 2;
  }
  return accuracy;
}
