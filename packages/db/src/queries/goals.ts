import {
  and,
  arrayContains,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  notInArray,
  notExists,
  or,
  sql,
} from 'drizzle-orm';
import type { Db } from '../client.js';
import { adaptiveLevels } from '../schema/adaptive.js';
import { games, imports, mistakeContexts, mistakes, puzzleAttempts } from '../schema/games.js';
import { goals } from '../schema/goals.js';
import { lessonProgress } from '../schema/lessons.js';
import { lichessPuzzles } from '../schema/puzzles.js';

export type GoalKindValue = (typeof goals.kind.enumValues)[number];

export interface GoalRow {
  id: string;
  kind: GoalKindValue;
  target: number;
  params: unknown;
  createdAt: Date;
  achievedAt: Date | null;
}

export interface RatingRow {
  timeClass: string;
  source: 'chesscom' | 'lichess';
  rating: number;
  playedAt: Date;
}

export interface GoalRepo {
  /** Active goals and those reached since the given time, oldest first. */
  list(playerId: string, achievedSince: Date): Promise<GoalRow[]>;
  create(
    playerId: string,
    goal: { kind: GoalKindValue; target: number; params: unknown },
  ): Promise<GoalRow | null>;
  /** False when the goal is not the player's. */
  remove(playerId: string, id: string): Promise<boolean>;
  achieve(id: string, at: Date): Promise<void>;
  /**
   * The player's rating per time class and source, newest first: the site's profile rating when the
   * sync read it, else the rating after the newest imported game.
   */
  ratings(playerId: string): Promise<RatingRow[]>;
  cleanGames(playerId: string, since: Date): Promise<number>;
  accuracies(playerId: string, since: Date, limit: number): Promise<number[]>;
  /** Solved puzzles since, opening drills left out. */
  puzzlesSolved(playerId: string, since: Date): Promise<number>;
  /** Mistake families, fixed when every mistake in them is. */
  families(playerId: string): Promise<{ fixed: number; open: number }>;
  /** Games played since, from any source. */
  gamesPlayed(playerId: string, since: Date): Promise<number>;
  /** Lichess puzzles of the theme solved since. */
  themePuzzles(playerId: string, theme: string, since: Date): Promise<number>;
  /** Lessons passed for the first time since. */
  lessonsPassed(playerId: string, since: Date): Promise<number>;
  adaptiveRating(playerId: string): Promise<number | null>;
}

const goalColumns = {
  id: goals.id,
  kind: goals.kind,
  target: goals.target,
  params: goals.params,
  createdAt: goals.createdAt,
  achievedAt: goals.achievedAt,
};

export function goalRepo(db: Db): GoalRepo {
  const imported = (playerId: string) =>
    and(eq(games.playerId, playerId), inArray(games.source, ['chesscom', 'lichess']));
  const myRating = sql<number>`case when ${games.myColor} = 'white' then ${games.whiteRating} else ${games.blackRating} end`;
  const count = sql<number>`count(*)`.mapWith(Number);
  const myAccuracy = sql<number>`case when ${games.myColor} = 'white' then ${games.whiteAccuracy} else ${games.blackAccuracy} end`;

  return {
    list: (playerId, achievedSince) =>
      db
        .select(goalColumns)
        .from(goals)
        .where(
          and(
            eq(goals.playerId, playerId),
            or(isNull(goals.achievedAt), gte(goals.achievedAt, achievedSince)),
          ),
        )
        .orderBy(goals.createdAt),
    async create(playerId, goal) {
      const [row] = await db
        .insert(goals)
        .values({ playerId, ...goal })
        .onConflictDoNothing()
        .returning(goalColumns);
      return row ?? null;
    },
    async remove(playerId, id) {
      const rows = await db
        .delete(goals)
        .where(and(eq(goals.id, id), eq(goals.playerId, playerId)))
        .returning({ id: goals.id });
      return rows.length > 0;
    },
    async achieve(id, at) {
      await db
        .update(goals)
        .set({ achievedAt: at })
        .where(and(eq(goals.id, id), isNull(goals.achievedAt)));
    },
    async ratings(playerId) {
      const rows = await db
        .selectDistinctOn([games.timeClass, games.source], {
          timeClass: games.timeClass,
          source: games.source,
          rating: myRating,
          playedAt: games.playedAt,
        })
        .from(games)
        .where(and(imported(playerId), isNotNull(games.timeClass), isNotNull(myRating)))
        .orderBy(games.timeClass, games.source, desc(games.playedAt));
      const profiles = await db
        .select({ source: imports.source, ratings: imports.ratings, at: imports.ratingsAt })
        .from(imports)
        .where(eq(imports.playerId, playerId));
      const fromProfiles: RatingRow[] = profiles.flatMap(({ source, ratings, at }) =>
        ratings && at
          ? Object.entries(ratings).flatMap(([timeClass, rating]) =>
              rating === undefined ? [] : [{ timeClass, source, rating, playedAt: at }],
            )
          : [],
      );
      const known = new Set(fromProfiles.map((r) => `${r.source}|${r.timeClass}`));
      return [
        ...fromProfiles,
        ...(rows as RatingRow[]).filter((r) => !known.has(`${r.source}|${r.timeClass}`)),
      ].sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
    },
    async cleanGames(playerId, since) {
      const [row] = await db
        .select({ n: sql<number>`count(*)`.mapWith(Number) })
        .from(games)
        .where(
          and(
            imported(playerId),
            eq(games.analysisStatus, 'done'),
            gte(games.playedAt, since),
            notExists(
              db
                .select({ one: sql`1` })
                .from(mistakes)
                .where(and(eq(mistakes.gameId, games.id), eq(mistakes.classification, 'blunder'))),
            ),
          ),
        );
      return row?.n ?? 0;
    },
    async accuracies(playerId, since, limit) {
      const rows = await db
        .select({ accuracy: myAccuracy })
        .from(games)
        .where(and(eq(games.playerId, playerId), gte(games.playedAt, since), isNotNull(myAccuracy)))
        .orderBy(desc(games.playedAt))
        .limit(limit);
      return rows.map((r) => r.accuracy);
    },
    async puzzlesSolved(playerId, since) {
      const [row] = await db
        .select({ n: sql<number>`count(*)`.mapWith(Number) })
        .from(puzzleAttempts)
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            eq(puzzleAttempts.success, true),
            notInArray(puzzleAttempts.source, ['opening', 'endgame', 'camp']),
            gte(puzzleAttempts.at, since),
          ),
        );
      return row?.n ?? 0;
    },
    async families(playerId) {
      const fixed = sql<boolean>`bool_and(${mistakeContexts.status} = 'fixed')`;
      const [row] = await db
        .select({
          fixed: sql<number>`count(*) filter (where f.fixed)`.mapWith(Number),
          open: sql<number>`count(*) filter (where not f.fixed)`.mapWith(Number),
        })
        .from(
          db
            .select({ fixed: fixed.as('fixed') })
            .from(mistakeContexts)
            .innerJoin(mistakes, eq(mistakes.id, mistakeContexts.mistakeId))
            .where(eq(mistakes.playerId, playerId))
            .groupBy(mistakeContexts.familyId)
            .as('f'),
        );
      return { fixed: row?.fixed ?? 0, open: row?.open ?? 0 };
    },
    async gamesPlayed(playerId, since) {
      const [row] = await db
        .select({ n: count })
        .from(games)
        .where(and(eq(games.playerId, playerId), gte(games.playedAt, since)));
      return row?.n ?? 0;
    },
    async themePuzzles(playerId, theme, since) {
      const [row] = await db
        .select({ n: count })
        .from(puzzleAttempts)
        .innerJoin(lichessPuzzles, eq(lichessPuzzles.id, puzzleAttempts.puzzleId))
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            eq(puzzleAttempts.source, 'lichess'),
            eq(puzzleAttempts.success, true),
            gte(puzzleAttempts.at, since),
            arrayContains(lichessPuzzles.themes, [theme]),
          ),
        );
      return row?.n ?? 0;
    },
    async lessonsPassed(playerId, since) {
      const [row] = await db
        .select({ n: count })
        .from(lessonProgress)
        .where(and(eq(lessonProgress.playerId, playerId), gte(lessonProgress.passedAt, since)));
      return row?.n ?? 0;
    },
    async adaptiveRating(playerId) {
      const [row] = await db
        .select({ rating: adaptiveLevels.rating })
        .from(adaptiveLevels)
        .where(eq(adaptiveLevels.playerId, playerId));
      return row?.rating ?? null;
    },
  };
}
