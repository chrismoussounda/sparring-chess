import { z } from 'zod';

export const THINKING_STEPS = ['change', 'forcing', 'loose', 'plan', 'candidates'] as const;
export type ThinkingStep = (typeof THINKING_STEPS)[number];

export const THINKING_SOURCES = ['revenge', 'repeat', 'puzzle', 'chance', 'blunder'] as const;
export type ThinkingSource = (typeof THINKING_SOURCES)[number];

/** A step's score from 0 to 1, or null when the player skipped it. */
const stepScore = z.number().min(0).max(1).nullable();

export const thinkingRunSchema = z.object({
  source: z.enum(THINKING_SOURCES),
  fen: z.string().min(1).max(100),
  scores: z.partialRecord(z.enum(THINKING_STEPS), stepScore),
  /** The whole routine was shown, not a faded one. */
  guided: z.boolean(),
});
export type ThinkingRun = z.infer<typeof thinkingRunSchema>;

export interface StepProfile {
  runs: number;
  /** Skipped steps count as 0. */
  average: number;
  skipped: number;
}
export interface ThinkingProfile {
  runs: number;
  steps: Partial<Record<ThinkingStep, StepProfile>>;
}

/** The profile reads recent runs only, so the routine fades as the player improves. */
export const PROFILE_RUNS = 20;

/** Steps a faded run left out are absent from its scores and do not count. */
export function thinkingProfile(
  runs: readonly Partial<Record<string, number | null>>[],
): ThinkingProfile {
  const profile: ThinkingProfile = { runs: runs.length, steps: {} };
  for (const step of THINKING_STEPS) {
    let count = 0;
    let total = 0;
    let skipped = 0;
    for (const scores of runs) {
      if (!(step in scores)) continue;
      count++;
      const score = scores[step];
      if (score == null) skipped++;
      else total += score;
    }
    if (count > 0) profile.steps[step] = { runs: count, average: total / count, skipped };
  }
  return profile;
}

/** Share of the right picks among everything picked or expected: 1 when both are empty. */
export function scorePicks(picked: readonly string[], expected: readonly string[]): number {
  const a = new Set(picked);
  const b = new Set(expected);
  const union = new Set([...a, ...b]);
  if (union.size === 0) return 1;
  let both = 0;
  for (const x of a) if (b.has(x)) both++;
  return both / union.size;
}

/**
 * Win chances (the player's view, 0–100) after each candidate the player checked, against the best
 * move's. A candidate within 5 points of the best is full marks; checking only one costs half.
 */
export function scoreCandidates(wins: readonly number[], bestWin: number): number {
  if (wins.length === 0) return 0;
  const loss = bestWin - Math.max(...wins);
  const quality = loss <= 5 ? 1 : loss <= 15 ? 0.5 : 0;
  return wins.length >= 2 ? quality : quality / 2;
}

/** Runs before the routine starts to fade. */
export const FADE_AFTER_RUNS = 5;
const WEAK = 0.7;
const STRONG = 0.8;

export type RoutinePlan =
  { kind: 'full' } | { kind: 'focus'; steps: ThinkingStep[] } | { kind: 'reminder' };

/**
 * Fading support: the whole routine at first, then only the weakest steps (at most two), then a
 * one-line reminder once every step scores well.
 */
export function routinePlan(profile: ThinkingProfile | null): RoutinePlan {
  if (!profile || profile.runs < FADE_AFTER_RUNS) return { kind: 'full' };
  const ranked = THINKING_STEPS.map((step) => ({
    step,
    average: profile.steps[step]?.average ?? 0,
  })).sort((a, b) => a.average - b.average);
  if (ranked[0]!.average >= STRONG) return { kind: 'reminder' };
  const weak = ranked.filter((r) => r.average < WEAK).slice(0, 2);
  return { kind: 'focus', steps: (weak.length ? weak : ranked.slice(0, 1)).map((r) => r.step) };
}
