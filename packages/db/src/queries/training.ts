import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, puzzleAttempts, repertoireMoves } from '../schema/games.js';
import { lessonProgress } from '../schema/lessons.js';
import { players } from '../schema/players.js';
import { botGames, dailyPlans, trainingDays } from '../schema/training.js';
import { visionScores } from '../schema/vision.js';

export type StreakRuleValue = 'any' | 'full';

export interface TrainingSettingsRow {
  timeZone: string | null;
  streakRule: StreakRuleValue;
}

export interface BotGameRecord {
  sessionId: string;
  result: 'win' | 'draw' | 'loss';
  reason: string;
  plies: number;
  revenge: boolean;
  opportunity: boolean;
  imitate: boolean;
  warnings?: number;
  /** Now when left out; a game played offline ended earlier. */
  endedAt?: Date;
}

export interface ActivityRow {
  puzzles: number;
  drills: number;
  endgames: number;
  games: number;
  reviewed: string[];
  repertoireAdded: number;
  lessons: number;
  vision: number;
}

export interface TrainingDayRow {
  day: string;
  items: number;
  planDone: boolean;
}

export interface ActivityRange {
  from: Date;
  to: Date;
  timeZone: string;
  /** Shorter bot games are left out. */
  minPlies: number;
}

export interface TrainingRepo {
  settings(playerId: string): Promise<TrainingSettingsRow>;
  setTimeZone(playerId: string, timeZone: string): Promise<void>;
  setStreakRule(playerId: string, rule: StreakRuleValue): Promise<void>;
  /** Keeps the first plan saved for the day and returns the stored items. */
  savePlan(playerId: string, day: string, items: unknown): Promise<unknown>;
  replacePlan(playerId: string, day: string, items: unknown): Promise<void>;
  plan(playerId: string, day: string): Promise<unknown | null>;
  plansSince(playerId: string, day: string): Promise<{ day: string; items: unknown }[]>;
  newestUnreviewed(
    playerId: string,
  ): Promise<{ id: string; opponent: string; playedAt: Date } | null>;
  /** False when the game is not the player's. */
  markReviewed(playerId: string, gameId: string): Promise<boolean>;
  /** With `replace`, a game finished offline takes the place of the timeout the server recorded. */
  recordBotGame(
    playerId: string,
    game: BotGameRecord,
    options?: { replace?: boolean },
  ): Promise<void>;
  /** Warnings per bot game ended after `since`, newest first. */
  recentWarnings(playerId: string, since: Date | null, limit: number): Promise<number[]>;
  /** The player's activity per local day, keyed YYYY-MM-DD. */
  activity(playerId: string, range: ActivityRange): Promise<Map<string, ActivityRow>>;
  firstActivity(playerId: string): Promise<Date | null>;
  days(playerId: string): Promise<TrainingDayRow[]>;
  saveDays(playerId: string, days: TrainingDayRow[]): Promise<void>;
}

const emptyActivity = (): ActivityRow => ({
  puzzles: 0,
  drills: 0,
  endgames: 0,
  games: 0,
  reviewed: [],
  repertoireAdded: 0,
  lessons: 0,
  vision: 0,
});

export function trainingRepo(db: Db): TrainingRepo {
  const localDate = (column: unknown, timeZone: string) =>
    sql<string>`to_char((${column} at time zone ${timeZone})::date, 'YYYY-MM-DD')`;

  async function plan(playerId: string, day: string) {
    const [row] = await db
      .select({ items: dailyPlans.items })
      .from(dailyPlans)
      .where(and(eq(dailyPlans.playerId, playerId), eq(dailyPlans.day, day)));
    return row?.items ?? null;
  }

  return {
    async settings(playerId) {
      const [row] = await db
        .select({ timeZone: players.timeZone, streakRule: players.streakRule })
        .from(players)
        .where(eq(players.id, playerId));
      return row ?? { timeZone: null, streakRule: 'any' };
    },
    async setTimeZone(playerId, timeZone) {
      await db.update(players).set({ timeZone }).where(eq(players.id, playerId));
    },
    async setStreakRule(playerId, streakRule) {
      await db.update(players).set({ streakRule }).where(eq(players.id, playerId));
    },
    async savePlan(playerId, day, items) {
      await db.insert(dailyPlans).values({ playerId, day, items }).onConflictDoNothing();
      return (await plan(playerId, day))!;
    },
    async replacePlan(playerId, day, items) {
      await db
        .insert(dailyPlans)
        .values({ playerId, day, items })
        .onConflictDoUpdate({ target: [dailyPlans.playerId, dailyPlans.day], set: { items } });
    },
    plan,
    plansSince: (playerId, day) =>
      db
        .select({ day: dailyPlans.day, items: dailyPlans.items })
        .from(dailyPlans)
        .where(and(eq(dailyPlans.playerId, playerId), gte(dailyPlans.day, day))),
    async newestUnreviewed(playerId) {
      const [row] = await db
        .select({
          id: games.id,
          opponent: sql<string>`case when ${games.myColor} = 'white' then ${games.black} else ${games.white} end`,
          playedAt: games.playedAt,
        })
        .from(games)
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.analysisStatus, 'done'),
            isNull(games.reviewedAt),
          ),
        )
        .orderBy(desc(games.playedAt))
        .limit(1);
      return row ?? null;
    },
    async markReviewed(playerId, gameId) {
      const rows = await db
        .update(games)
        .set({ reviewedAt: sql`coalesce(${games.reviewedAt}, now())` })
        .where(and(eq(games.id, gameId), eq(games.playerId, playerId)))
        .returning({ id: games.id });
      return rows.length > 0;
    },
    async recordBotGame(playerId, game, options) {
      const insert = db.insert(botGames).values({ playerId, ...game });
      await (options?.replace
        ? insert.onConflictDoUpdate({
            target: botGames.sessionId,
            set: {
              result: game.result,
              reason: game.reason,
              plies: game.plies,
              ...(game.warnings !== undefined && { warnings: game.warnings }),
              endedAt: game.endedAt ?? new Date(),
            },
            setWhere: and(
              eq(botGames.playerId, playerId),
              inArray(botGames.reason, ['timeout', 'timeout-vs-insufficient']),
            ),
          })
        : insert.onConflictDoNothing());
    },
    async recentWarnings(playerId, since, limit) {
      const rows = await db
        .select({ warnings: botGames.warnings })
        .from(botGames)
        .where(
          and(
            eq(botGames.playerId, playerId),
            isNotNull(botGames.warnings),
            since ? gt(botGames.endedAt, since) : undefined,
          ),
        )
        .orderBy(desc(botGames.endedAt))
        .limit(limit);
      return rows.flatMap((r) => (r.warnings === null ? [] : [r.warnings]));
    },
    async activity(playerId, { from, to, timeZone, minPlies }) {
      const within = (column: Parameters<typeof gte>[0]) =>
        sql`${column} >= ${from.toISOString()}::timestamptz and ${column} < ${to.toISOString()}::timestamptz`;
      const attemptDay = localDate(puzzleAttempts.at, timeZone);
      const gameDay = localDate(botGames.endedAt, timeZone);
      const reviewDay = localDate(games.reviewedAt, timeZone);
      const moveDay = localDate(repertoireMoves.createdAt, timeZone);
      const lessonDay = localDate(lessonProgress.updatedAt, timeZone);
      const visionDay = localDate(visionScores.updatedAt, timeZone);
      // Only the last run of a lesson or a vision game keeps its day, so each counts once.
      const [attempts, played, reviewed, added, lessons, vision] = await Promise.all([
        db
          .select({
            day: attemptDay,
            drills:
              sql<number>`count(*) filter (where ${puzzleAttempts.source} = 'opening')`.mapWith(
                Number,
              ),
            endgames:
              sql<number>`count(*) filter (where ${puzzleAttempts.source} = 'endgame')`.mapWith(
                Number,
              ),
            puzzles:
              sql<number>`count(*) filter (where ${puzzleAttempts.source} not in ('opening', 'endgame', 'camp'))`.mapWith(
                Number,
              ),
          })
          .from(puzzleAttempts)
          .where(and(eq(puzzleAttempts.playerId, playerId), within(puzzleAttempts.at)))
          .groupBy(sql`1`),
        db
          .select({ day: gameDay, n: sql<number>`count(*)`.mapWith(Number) })
          .from(botGames)
          .where(
            and(
              eq(botGames.playerId, playerId),
              gte(botGames.plies, minPlies),
              within(botGames.endedAt),
            ),
          )
          .groupBy(sql`1`),
        db
          .select({ day: reviewDay, ids: sql<string[]>`array_agg(${games.id}::text)` })
          .from(games)
          .where(and(eq(games.playerId, playerId), within(games.reviewedAt)))
          .groupBy(sql`1`),
        db
          .select({ day: moveDay, n: sql<number>`count(*)`.mapWith(Number) })
          .from(repertoireMoves)
          .where(
            and(
              eq(repertoireMoves.playerId, playerId),
              eq(repertoireMoves.own, true),
              within(repertoireMoves.createdAt),
            ),
          )
          .groupBy(sql`1`),
        db
          .select({ day: lessonDay, n: sql<number>`count(*)`.mapWith(Number) })
          .from(lessonProgress)
          .where(and(eq(lessonProgress.playerId, playerId), within(lessonProgress.updatedAt)))
          .groupBy(sql`1`),
        db
          .select({ day: visionDay, n: sql<number>`count(*)`.mapWith(Number) })
          .from(visionScores)
          .where(and(eq(visionScores.playerId, playerId), within(visionScores.updatedAt)))
          .groupBy(sql`1`),
      ]);
      const days = new Map<string, ActivityRow>();
      const at = (day: string) => {
        let row = days.get(day);
        if (!row) days.set(day, (row = emptyActivity()));
        return row;
      };
      for (const { day, puzzles, drills, endgames } of attempts) {
        Object.assign(at(day), { puzzles, drills, endgames });
      }
      for (const r of played) at(r.day).games = r.n;
      for (const r of reviewed) at(r.day).reviewed = r.ids;
      for (const r of added) at(r.day).repertoireAdded = r.n;
      for (const r of lessons) at(r.day).lessons = r.n;
      for (const r of vision) at(r.day).vision = r.n;
      return days;
    },
    async firstActivity(playerId) {
      const firsts = await Promise.all([
        db
          .select({ at: puzzleAttempts.at })
          .from(puzzleAttempts)
          .where(eq(puzzleAttempts.playerId, playerId))
          .orderBy(asc(puzzleAttempts.at))
          .limit(1),
        db
          .select({ at: botGames.endedAt })
          .from(botGames)
          .where(eq(botGames.playerId, playerId))
          .orderBy(asc(botGames.endedAt))
          .limit(1),
        db
          .select({ at: sql<string | null>`min(${games.reviewedAt})` })
          .from(games)
          .where(eq(games.playerId, playerId)),
        db
          .select({ at: sql<string | null>`min(${repertoireMoves.createdAt})` })
          .from(repertoireMoves)
          .where(and(eq(repertoireMoves.playerId, playerId), eq(repertoireMoves.own, true))),
        db
          .select({ at: sql<string | null>`min(${lessonProgress.createdAt})` })
          .from(lessonProgress)
          .where(eq(lessonProgress.playerId, playerId)),
        db
          .select({ at: sql<string | null>`min(${visionScores.createdAt})` })
          .from(visionScores)
          .where(eq(visionScores.playerId, playerId)),
      ]);
      const dates = firsts.flatMap((rows) => rows.flatMap((r) => (r.at ? [new Date(r.at)] : [])));
      return dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
    },
    days: (playerId) =>
      db
        .select({
          day: trainingDays.day,
          items: trainingDays.items,
          planDone: trainingDays.planDone,
        })
        .from(trainingDays)
        .where(eq(trainingDays.playerId, playerId))
        .orderBy(asc(trainingDays.day)),
    async saveDays(playerId, days) {
      if (days.length === 0) return;
      await db
        .insert(trainingDays)
        .values(days.map((d) => ({ playerId, ...d })))
        .onConflictDoUpdate({
          target: [trainingDays.playerId, trainingDays.day],
          set: { items: sql`excluded.items`, planDone: sql`excluded.plan_done` },
        });
    },
  };
}
