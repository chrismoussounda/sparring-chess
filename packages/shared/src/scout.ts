import { z } from 'zod';
import type { TimeClass } from './games/record.js';
import { timeClassOfControl, type TimeControl } from './play/time-control.js';
import { chessUsernameSchema } from './players.js';
import { toLichess } from './rating.js';
import type { ScoutReport } from './scoutReport.js';

export const SCOUT_SOURCES = ['chesscom', 'lichess'] as const;
export type ScoutSource = (typeof SCOUT_SOURCES)[number];

/** quick reads only what the site gives; standard and deep run the engine on the latest games. */
export const SCOUT_DEPTHS = ['quick', 'standard', 'deep'] as const;
export type ScoutDepth = (typeof SCOUT_DEPTHS)[number];

export const SCOUT_STATUSES = ['queued', 'fetching', 'analysing', 'ready', 'failed'] as const;
export type ScoutStatus = (typeof SCOUT_STATUSES)[number];

export const SCOUT_MONTHS = 12;
export const SCOUT_MAX_GAMES = 300;
export const SCOUT_STALE_DAYS = 7;

/** How many of the latest games each depth sends to the engine, and how deep (null: the analysis depth). */
export const SCOUT_ENGINE: Record<ScoutDepth, { games: number; depth: number | null }> = {
  quick: { games: 0, depth: null },
  standard: { games: 30, depth: 10 },
  deep: { games: 50, depth: null },
};

export type ScoutRatings = Partial<Record<TimeClass, number>>;

export function deeperScout(a: ScoutDepth, b: ScoutDepth): ScoutDepth {
  return SCOUT_DEPTHS.indexOf(a) >= SCOUT_DEPTHS.indexOf(b) ? a : b;
}

export function scoutIsStale(builtAt: Date | null, now: Date): boolean {
  return !builtAt || now.getTime() - builtAt.getTime() > SCOUT_STALE_DAYS * 86_400_000;
}

/** What a scout request has to run: everything, only the engine pass for a deeper depth, or nothing. */
export function scoutAction(
  current: { status: ScoutStatus; depth: ScoutDepth; builtAt: Date | null } | null,
  depth: ScoutDepth,
  now: Date,
): 'fetch' | 'analyse' | null {
  if (!current || current.status === 'failed') return 'fetch';
  if (current.status !== 'ready') return null;
  if (scoutIsStale(current.builtAt, now)) return 'fetch';
  return deeperScout(current.depth, depth) !== current.depth ? 'analyse' : null;
}

export const scoutRequestSchema = z.object({
  source: z.enum(SCOUT_SOURCES),
  username: chessUsernameSchema,
  depth: z.enum(SCOUT_DEPTHS),
});
export type ScoutRequest = z.input<typeof scoutRequestSchema>;

export interface ScoutView {
  id: string;
  source: ScoutSource;
  username: string;
  displayName: string | null;
  depth: ScoutDepth;
  status: ScoutStatus;
  /** `not-found` when the site has no such player. */
  error: string | null;
  ratings: ScoutRatings;
  games: number;
  builtAt: string | null;
  /** With the viewer's own record against them when they sent their device token. */
  report: ScoutReport | null;
}

/** Their rating on the Lichess scale for a game's time class, else rapid, else blitz. */
export function scoutRating(
  scout: { source: ScoutSource; ratings: ScoutRatings },
  timeControl: TimeControl,
): number | null {
  const timeClass = [timeClassOfControl(timeControl) ?? 'rapid', 'rapid', 'blitz'].find(
    (c) => scout.ratings[c as TimeClass] !== undefined,
  ) as TimeClass | undefined;
  if (!timeClass) return null;
  const rating = scout.ratings[timeClass]!;
  return scout.source === 'lichess' ? rating : toLichess(rating, timeClass);
}
