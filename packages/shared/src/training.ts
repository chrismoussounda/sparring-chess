import { z } from 'zod';
import type { DrillCounts } from './drill.js';
import { isPuzzleTheme, type PuzzleTheme } from './lichessPuzzles.js';
import { VISION_GAMES, visionGameSchema, type VisionGameId } from './vision/games.js';

export const STREAK_RULES = ['any', 'full'] as const;
export type StreakRule = (typeof STREAK_RULES)[number];

export const PLAN_PUZZLES = 5;
/** A new player's plan is 10 to 15 minutes: one lesson, a few puzzles, one vision game, one game. */
export const PLAN_NEW_PUZZLES = 3;
export const PLAN_ENDGAMES_MAX = 3;
/** The most opening cards one plan asks for, however many are due. */
export const PLAN_DRILL_MAX = 10;
/** Shorter games against the bot do not count, so a resignation at move 2 is no training. */
export const PLAN_GAME_MIN_PLIES = 20;
/** How far back the streak is rebuilt when nothing is stored yet. */
export const STREAK_HISTORY_DAYS = 365;

export const planItemSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('build-repertoire') }),
  z.object({
    kind: z.literal('drill'),
    color: z.enum(['white', 'black']),
    target: z.number().int().min(1),
  }),
  z.object({ kind: z.literal('puzzles'), target: z.number().int().min(1) }),
  z.object({ kind: z.literal('endgames'), target: z.number().int().min(1) }),
  z.object({
    kind: z.literal('game'),
    revenge: z.boolean(),
    theme: z.custom<PuzzleTheme>(isPuzzleTheme).nullable(),
    adaptive: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('lesson'),
    lessonId: z.string(),
    title: z.object({ en: z.string(), fr: z.string() }),
  }),
  z.object({ kind: z.literal('vision'), game: visionGameSchema }),
  z.object({
    kind: z.literal('review'),
    gameId: z.uuid(),
    opponent: z.string(),
    playedAt: z.string(),
  }),
]);
export type PlanItem = z.infer<typeof planItemSchema>;
export type PlanItemView = PlanItem & { done: boolean; progress: number };

export interface PlanInputs {
  drill: { white: DrillCounts; black: DrillCounts };
  mistakesDue: number;
  /** Endgame reviews due and own endgames never tried, and curriculum lessons never finished. */
  endgames: { waiting: number; lessonsLeft: number };
  weakestTheme: PuzzleTheme | null;
  reviewGame: { id: string; opponent: string; playedAt: Date } | null;
  /** Set for a player at the `new` level: their next lesson and how often they played each vision game. */
  newPlayer?: {
    nextLesson: { id: string; title: { en: string; fr: string } } | null;
    visionPlays: Partial<Record<VisionGameId, number>>;
  };
}

/** The vision game played least, the earliest in the list on a tie: the easy ones come first. */
export function planVisionGame(plays: Partial<Record<VisionGameId, number>>): VisionGameId {
  let pick: VisionGameId = VISION_GAMES[0].id;
  for (const { id } of VISION_GAMES) if ((plays[id] ?? 0) < (plays[pick] ?? 0)) pick = id;
  return pick;
}

function newPlayerPlan(
  inputs: PlanInputs,
  newPlayer: NonNullable<PlanInputs['newPlayer']>,
): PlanItem[] {
  const items: PlanItem[] = [];
  const { nextLesson } = newPlayer;
  if (nextLesson) items.push({ kind: 'lesson', lessonId: nextLesson.id, title: nextLesson.title });
  items.push({ kind: 'puzzles', target: PLAN_NEW_PUZZLES });
  items.push({ kind: 'vision', game: planVisionGame(newPlayer.visionPlays) });
  items.push(
    inputs.mistakesDue > 0
      ? { kind: 'game', revenge: true, theme: null }
      : { kind: 'game', revenge: false, theme: null, adaptive: true },
  );
  return items;
}

/**
 * The day's plan: an opening drill, puzzles, endgames, a game against the bot and a game to
 * review. Endgames come from the reviews waiting, else one new lesson until the curriculum is done.
 * A new player gets a shorter plan built around the learning path.
 */
export function buildPlan(inputs: PlanInputs): PlanItem[] {
  if (inputs.newPlayer) return newPlayerPlan(inputs, inputs.newPlayer);
  const items: PlanItem[] = [];
  const { white, black } = inputs.drill;
  const waiting = (c: DrillCounts) => c.due + c.new;
  if (white.total + black.total === 0) items.push({ kind: 'build-repertoire' });
  else if (waiting(white) + waiting(black) > 0) {
    const color = waiting(white) >= waiting(black) ? 'white' : 'black';
    const target = Math.min(waiting(color === 'white' ? white : black), PLAN_DRILL_MAX);
    items.push({ kind: 'drill', color, target });
  }
  items.push({ kind: 'puzzles', target: PLAN_PUZZLES });
  const { waiting: endgames, lessonsLeft } = inputs.endgames;
  if (endgames > 0) {
    items.push({ kind: 'endgames', target: Math.min(endgames, PLAN_ENDGAMES_MAX) });
  } else if (lessonsLeft > 0) items.push({ kind: 'endgames', target: 1 });
  items.push(
    inputs.mistakesDue > 0
      ? { kind: 'game', revenge: true, theme: null }
      : { kind: 'game', revenge: false, theme: inputs.weakestTheme },
  );
  if (inputs.reviewGame) {
    const { id, opponent, playedAt } = inputs.reviewGame;
    items.push({ kind: 'review', gameId: id, opponent, playedAt: playedAt.toISOString() });
  }
  return items;
}

export interface DayActivity {
  puzzles: number;
  drills: number;
  endgames: number;
  games: number;
  reviewed: string[];
  repertoireAdded: number;
  /** Lessons and vision games played that day, each counted once however often it was replayed. */
  lessons: number;
  vision: number;
}

export const NO_ACTIVITY: DayActivity = {
  puzzles: 0,
  endgames: 0,
  drills: 0,
  games: 0,
  reviewed: [],
  repertoireAdded: 0,
  lessons: 0,
  vision: 0,
};

export function planProgress(items: readonly PlanItem[], activity: DayActivity): PlanItemView[] {
  return items.map((item) => {
    const [progress, target] =
      item.kind === 'build-repertoire'
        ? [Math.min(activity.repertoireAdded, 1), 1]
        : item.kind === 'drill'
          ? [Math.min(activity.drills, item.target), item.target]
          : item.kind === 'puzzles'
            ? [Math.min(activity.puzzles, item.target), item.target]
            : item.kind === 'endgames'
              ? [Math.min(activity.endgames, item.target), item.target]
              : item.kind === 'game'
                ? [Math.min(activity.games, 1), 1]
                : item.kind === 'lesson'
                  ? [Math.min(activity.lessons, 1), 1]
                  : item.kind === 'vision'
                    ? [Math.min(activity.vision, 1), 1]
                    : [activity.reviewed.includes(item.gameId) ? 1 : 0, 1];
    return { ...item, progress, done: progress >= target };
  });
}

/** Finished training items, whatever the plan said: one puzzle is enough for the "any" rule. */
export const trainingItems = (a: DayActivity) =>
  a.puzzles +
  a.drills +
  a.endgames +
  a.games +
  a.lessons +
  a.vision +
  a.reviewed.length +
  (a.repertoireAdded > 0 ? 1 : 0);

export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function wallClock(at: Date, timeZone: string) {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, format);
  }
  const parts = Object.fromEntries(format.formatToParts(at).map((p) => [p.type, p.value]));
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    ms: Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!),
  };
}

/** The date on the player's own calendar, as YYYY-MM-DD. */
export const localDay = (at: Date, timeZone: string) => wallClock(at, timeZone).day;

const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);

export const addDays = (day: string, n: number) =>
  new Date(dayMs(day) + n * 86_400_000).toISOString().slice(0, 10);

const offsetAt = (at: number, timeZone: string) =>
  wallClock(new Date(at), timeZone).ms - Math.floor(at / 60_000) * 60_000;

/**
 * The instant the local day starts. Midnight is tried at the offsets in force half a day before
 * and after: where clocks jump at midnight, only one of them lands on the day itself.
 */
export function dayStart(day: string, timeZone: string): Date {
  const midnight = dayMs(day);
  const halfDay = 14 * 3_600_000;
  const starts = [offsetAt(midnight - halfDay, timeZone), offsetAt(midnight + halfDay, timeZone)]
    .map((offset) => midnight - offset)
    .filter((at) => localDay(new Date(at), timeZone) === day);
  // A day the zone skipped (Samoa, 2011-12-30) is empty: it starts when the next one does.
  if (starts.length === 0) return dayStart(addDays(day, 1), timeZone);
  return new Date(Math.min(...starts));
}

/** Monday of the day's week: one freeze per week. */
export function weekOf(day: string) {
  const weekday = (new Date(dayMs(day)).getUTCDay() + 6) % 7;
  return addDays(day, -weekday);
}

export interface TrainingDay {
  day: string;
  items: number;
  planDone: boolean;
}

export interface StreakView {
  rule: StreakRule;
  current: number;
  best: number;
  /** Today already counts. */
  today: boolean;
  /** This week's freeze is still there. */
  freezeLeft: boolean;
  /** Missed days the current streak survived on a freeze. */
  frozen: string[];
}

/**
 * Days in a row that meet the rule. A missed day is frozen when the week's freeze is unused and a
 * streak is running; today never breaks it, since the day is not over.
 */
export function streakOf(
  days: readonly TrainingDay[],
  rule: StreakRule,
  today: string,
): StreakView {
  const kept = new Map(days.map((d) => [d.day, rule === 'any' ? d.items > 0 : d.planDone]));
  const first = days.map((d) => d.day).sort()[0];
  const weeksFrozen = new Set<string>();
  let current = 0;
  let best = 0;
  let frozen: string[] = [];
  for (let day = first ?? today; day <= today; day = addDays(day, 1)) {
    if (kept.get(day)) {
      current += 1;
      best = Math.max(best, current);
    } else if (day === today) {
      break;
    } else if (current > 0 && !weeksFrozen.has(weekOf(day))) {
      weeksFrozen.add(weekOf(day));
      frozen.push(day);
    } else {
      current = 0;
      frozen = [];
    }
  }
  return {
    rule,
    current,
    best,
    today: kept.get(today) ?? false,
    freezeLeft: !weeksFrozen.has(weekOf(today)),
    frozen,
  };
}

export const planQuerySchema = z.object({
  tz: z.string().min(1).max(64).refine(isTimeZone),
});

export const trainingSettingsSchema = z.object({ streakRule: z.enum(STREAK_RULES) });
export type TrainingSettings = z.infer<typeof trainingSettingsSchema>;

export interface DailyPlanView {
  day: string;
  items: PlanItemView[];
  done: boolean;
  streak: StreakView;
}
