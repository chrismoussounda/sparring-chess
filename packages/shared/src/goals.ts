import { z } from 'zod';
import { TIME_CLASSES, type TimeClass } from './games/record.js';
import type { PlayerProfile } from './profile.js';

export const GOAL_KINDS = [
  'rating',
  'clean-games',
  'puzzles-week',
  'accuracy',
  'fix-mistakes',
] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const MAX_ACTIVE_GOALS = 3;
/** Accuracy is the average of the latest games since the goal was set, once there are enough. */
export const ACCURACY_GAMES = 10;
export const ACCURACY_MIN_GAMES = 5;
/** Reached goals stay on show this long. */
export const ACHIEVED_SHOWN_DAYS = 14;

const target = (max: number) => z.number().int().min(1).max(max);
const ratedClasses = TIME_CLASSES.filter((c) => c !== 'daily') as Exclude<TimeClass, 'daily'>[];

export const goalInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('rating'),
    target: z.number().int().min(100).max(3500),
    timeClass: z.enum(
      ratedClasses as [Exclude<TimeClass, 'daily'>, ...Exclude<TimeClass, 'daily'>[]],
    ),
  }),
  z.object({ kind: z.literal('clean-games'), target: target(50) }),
  z.object({ kind: z.literal('puzzles-week'), target: target(500) }),
  z.object({ kind: z.literal('accuracy'), target: target(99) }),
  z.object({ kind: z.literal('fix-mistakes'), target: target(200) }),
]);
export type GoalInput = z.infer<typeof goalInputSchema>;

/** What a goal remembers from the day it was set, to measure from there. */
export interface GoalParams {
  timeClass?: string;
  /** The rating source, so chess.com and Lichess numbers are not mixed. */
  source?: string;
  start?: number | null;
}

export interface GoalMetrics {
  rating: number | null;
  cleanGames: number;
  puzzlesThisWeek: number;
  /** Newest first, since the goal was set. */
  accuracies: number[];
  fixed: number;
}

export function goalProgress(
  goal: { kind: GoalKind; target: number; params: GoalParams },
  metrics: GoalMetrics,
): { current: number | null; done: boolean } {
  let current: number | null;
  switch (goal.kind) {
    case 'rating':
      current = metrics.rating;
      break;
    case 'clean-games':
      current = metrics.cleanGames;
      break;
    case 'puzzles-week':
      current = metrics.puzzlesThisWeek;
      break;
    case 'accuracy': {
      const recent = metrics.accuracies.slice(0, ACCURACY_GAMES);
      current =
        recent.length >= ACCURACY_MIN_GAMES
          ? Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10
          : null;
      break;
    }
    case 'fix-mistakes':
      current = Math.max(0, metrics.fixed - (goal.params.start ?? 0));
      break;
  }
  return { current, done: current !== null && current >= goal.target };
}

export interface SuggestionContext {
  ratings: Partial<Record<string, number>>;
  puzzlesLastWeek: number;
  openFamilies: number;
  active: readonly GoalKind[];
}

const roundUp = (n: number, step: number) => Math.ceil(n / step) * step;

/** A next step for each kind the player has no goal for, from their profile. */
export function suggestGoals(profile: PlayerProfile | null, ctx: SuggestionContext): GoalInput[] {
  const out: GoalInput[] = [];
  const main = [...(profile?.timeClasses ?? [])]
    .filter((c) => c.timeClass !== 'daily' && ctx.ratings[c.timeClass] !== undefined)
    .sort((a, b) => b.games - a.games)[0];
  const rating = main && ctx.ratings[main.timeClass];
  if (main && rating !== undefined) {
    const parsed = goalInputSchema.safeParse({
      kind: 'rating',
      timeClass: main.timeClass,
      target: roundUp(rating + 1, 50) + 50,
    });
    if (parsed.success) out.push(parsed.data);
  }
  const blunders = profile?.perGame.blunders ?? 0;
  if (blunders > 0) out.push({ kind: 'clean-games', target: blunders >= 1 ? 3 : 5 });
  out.push({
    kind: 'puzzles-week',
    target: Math.min(200, Math.max(20, roundUp(ctx.puzzlesLastWeek * 1.5, 5))),
  });
  if (profile?.accuracy != null) {
    out.push({ kind: 'accuracy', target: Math.min(95, Math.round(profile.accuracy) + 5) });
  }
  if (ctx.openFamilies > 0) {
    out.push({ kind: 'fix-mistakes', target: Math.min(5, ctx.openFamilies) });
  }
  return out.filter((g) => !ctx.active.includes(g.kind));
}

export interface GoalView {
  id: string;
  kind: GoalKind;
  target: number;
  timeClass: string | null;
  /** Where the player stood when the goal was set. */
  start: number | null;
  current: number | null;
  createdAt: string;
  achievedAt: string | null;
}

export interface GoalsResponse {
  goals: GoalView[];
  suggestions: GoalInput[];
}
