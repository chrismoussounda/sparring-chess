import type { MistakeStatus } from './games/views.js';
import type { RevengeTarget } from './play/protocol.js';
import { schedulePuzzle, type PuzzleSchedule } from './puzzles.js';
import type { SrsCard } from './srs.js';

export const REVENGE_OUTCOMES = ['fixed', 'repeated'] as const;
export type RevengeOutcome = (typeof REVENGE_OUTCOMES)[number];

export const REPLAY_GOALS = ['win', 'draw'] as const;
export type ReplayGoal = (typeof REPLAY_GOALS)[number];

/**
 * What to aim for from the position before a mistake, by the player's win chance there (0-100):
 * nothing when it was lost anyway.
 */
export function replayGoal(winBefore: number | null): ReplayGoal | null {
  if (winBefore === null) return null;
  if (winBefore >= 65) return 'win';
  return winBefore >= 35 ? 'draw' : null;
}

export const goalReached = (goal: ReplayGoal, result: 'win' | 'draw' | 'loss') =>
  result === 'win' || (goal === 'draw' && result === 'draw');

/**
 * Meeting a mistake again over the board is scheduled like its puzzle: getting it right counts as a
 * clean solve, or a solve with a hint when the thinking routine helped; playing it again resets the
 * run and marks it repeated.
 */
export function scheduleRevenge(
  state: { status: MistakeStatus; timesFixed: number; card: SrsCard | null },
  outcome: RevengeOutcome,
  now: Date,
  helped = false,
): PuzzleSchedule {
  const schedule = schedulePuzzle(state, outcome === 'fixed', now, helped ? 1 : 0);
  return outcome === 'repeated' ? { ...schedule, status: 'repeated' } : schedule;
}

export interface RevengeCandidate {
  status: MistakeStatus;
  timesSeen: number;
  nextDueAt: Date | null;
  playedAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Weight of a mistake as a revenge target: due ones, repeated families and recent games first. */
export function revengeWeight(candidate: RevengeCandidate, now: Date): number {
  if (candidate.status === 'fixed') return 0;
  const due = !candidate.nextDueAt || candidate.nextDueAt <= now ? 3 : 1;
  const ageDays = Math.max(0, now.getTime() - candidate.playedAt.getTime()) / DAY_MS;
  return due * candidate.timesSeen * (1 / (1 + ageDays / 30));
}

/** Draws a target by weight, so the same mistake does not come back every game. */
export function pickRevengeTarget<T extends RevengeCandidate>(
  candidates: readonly T[],
  now: Date,
  random: () => number = Math.random,
): T | null {
  const weights = candidates.map((c) => revengeWeight(c, now));
  const total = weights.reduce((sum, w) => sum + w, 0);
  if (total <= 0) return null;
  let roll = random() * total;
  for (let i = 0; i < candidates.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) return candidates[i]!;
  }
  return candidates.findLast((_, i) => weights[i]! > 0) ?? null;
}

export const MISTAKE_STATUSES = [
  'new',
  'repeated',
  'improving',
  'fixed',
] as const satisfies readonly MistakeStatus[];

export type MistakeTarget = Extract<RevengeTarget, { kind: 'mistake' }>;
export type PitfallTarget = Extract<RevengeTarget, { kind: 'pitfall' }>;

export interface RevengeOption extends MistakeTarget {
  status: MistakeStatus;
  timesSeen: number;
  due: boolean;
}

export interface PitfallOption extends PitfallTarget {
  status: MistakeStatus;
  /** Revenge games that reached it. */
  met: number;
}

export interface RevengeOverview {
  counts: Record<MistakeStatus, number>;
  options: RevengeOption[];
  pitfalls: {
    counts: Record<MistakeStatus, number>;
    options: PitfallOption[];
    /** Some of the player's opening positions are still being checked. */
    scanning: boolean;
  };
}
