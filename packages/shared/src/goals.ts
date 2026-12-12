import type { z } from 'zod';
import { ADAPTIVE_START, ADAPTIVE_STEP } from './adaptive.js';
import { goalInputSchema } from './goals.schema.js';
import type { PuzzleTheme } from './lichessPuzzles.js';
import { MAX_RATING } from './play/strength.js';
import type { PlayerProfile } from './profile.js';

export const GOAL_KINDS = [
  'rating',
  'clean-games',
  'puzzles-week',
  'accuracy',
  'fix-mistakes',
  'games-played',
  'theme-puzzles',
  'lessons-passed',
  'adaptive-level',
] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export const MAX_ACTIVE_GOALS = 3;
/** Accuracy is the average of the latest games since the goal was set, once there are enough. */
export const ACCURACY_GAMES = 10;
export const ACCURACY_MIN_GAMES = 5;

/** Average of the latest games' accuracies (newest first), or null with too few games. */
export function recentAccuracy(accuracies: number[]): number | null {
  const recent = accuracies.slice(0, ACCURACY_GAMES);
  if (recent.length < ACCURACY_MIN_GAMES) return null;
  return Math.round((recent.reduce((a, b) => a + b, 0) / recent.length) * 10) / 10;
}
/** Reached goals stay on show this long. */
export const ACHIEVED_SHOWN_DAYS = 14;

export type GoalInput = z.infer<typeof goalInputSchema>;

/** What a goal remembers from the day it was set, to measure from there. */
export interface GoalParams {
  timeClass?: string;
  /** The rating source, so chess.com and Lichess numbers are not mixed. */
  source?: string;
  start?: number | null;
  theme?: PuzzleTheme;
}

export interface GoalMetrics {
  rating: number | null;
  cleanGames: number;
  puzzlesThisWeek: number;
  /** Newest first, since the goal was set. */
  accuracies: number[];
  fixed: number;
  gamesPlayed: number;
  themePuzzles: number;
  lessonsPassed: number;
  /** The "grows with me" engine's rating; null before the player has one. */
  adaptiveRating: number | null;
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
      current = recentAccuracy(metrics.accuracies);
      break;
    }
    case 'fix-mistakes':
      current = Math.max(0, metrics.fixed - (goal.params.start ?? 0));
      break;
    case 'games-played':
      current = metrics.gamesPlayed;
      break;
    case 'theme-puzzles':
      current = metrics.themePuzzles;
      break;
    case 'lessons-passed':
      current = metrics.lessonsPassed;
      break;
    case 'adaptive-level':
      current = metrics.adaptiveRating;
      break;
  }
  return { current, done: current !== null && current >= goal.target };
}

export interface SuggestionContext {
  ratings: Partial<Record<string, number>>;
  puzzlesLastWeek: number;
  openFamilies: number;
  active: readonly GoalKind[];
  /** Average over the last games, as the accuracy goal measures it; null with too few games. */
  recentAccuracy?: number | null;
  /** Set for a player on the new-player path: their first goals come before the usual ones. */
  newPlayer?: { adaptiveRating: number | null; theme: PuzzleTheme };
}

export const EARLY_GOAL_TARGETS = { lessons: 3, games: 5, themePuzzles: 10, levelSteps: 2 };

function earlyGoals(newPlayer: NonNullable<SuggestionContext['newPlayer']>): GoalInput[] {
  const rating = newPlayer.adaptiveRating ?? ADAPTIVE_START;
  const out: GoalInput[] = [
    { kind: 'lessons-passed', target: EARLY_GOAL_TARGETS.lessons },
    { kind: 'games-played', target: EARLY_GOAL_TARGETS.games },
  ];
  if (rating < MAX_RATING) {
    out.push({
      kind: 'adaptive-level',
      target: Math.min(MAX_RATING, rating + EARLY_GOAL_TARGETS.levelSteps * ADAPTIVE_STEP),
    });
  }
  out.push({
    kind: 'theme-puzzles',
    theme: newPlayer.theme,
    target: EARLY_GOAL_TARGETS.themePuzzles,
  });
  return out;
}

const roundUp = (n: number, step: number) => Math.ceil(n / step) * step;

/** A next step for each kind the player has no goal for, from their profile. */
export function suggestGoals(profile: PlayerProfile | null, ctx: SuggestionContext): GoalInput[] {
  const out: GoalInput[] = ctx.newPlayer ? earlyGoals(ctx.newPlayer) : [];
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
  // From the games the goal will count, not the all-time average: a target below the
  // player's recent level would be met without trying.
  const accuracy = ctx.recentAccuracy ?? profile?.accuracy;
  if (accuracy != null && Math.round(accuracy) < 95) {
    out.push({ kind: 'accuracy', target: Math.min(95, Math.round(accuracy) + 5) });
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
  theme: PuzzleTheme | null;
  start: number | null;
  current: number | null;
  createdAt: string;
  achievedAt: string | null;
}

export interface GoalsResponse {
  goals: GoalView[];
  suggestions: GoalInput[];
}
