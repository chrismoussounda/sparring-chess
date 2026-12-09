import { and, arrayOverlaps, desc, eq, inArray, isNotNull, notExists, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { analyses, games, mistakeContexts, mistakes, puzzleAttempts } from '../schema/games.js';
import { lessonProgress } from '../schema/lessons.js';
import { lichessPuzzles, puzzleRatings } from '../schema/puzzles.js';
import { players } from '../schema/players.js';
import { badges, playerSkills, playRatings } from '../schema/skills.js';

export interface SkillQuery {
  key: string;
  lessonIds: readonly string[];
  themes: readonly string[];
}

export interface SkillEvidenceRow {
  key: string;
  lessons: { passed: number; total: number };
  puzzles: { solved: number; tried: number };
  mistakes: number;
}

export interface SkillWindows {
  /** Latest Lichess attempts of the skill's themes. */
  puzzles: number;
  /** Latest analysed games whose mistakes count. */
  games: number;
}

export interface PlayRatingRow {
  rating: number;
  deviation: number;
  volatility: number;
  games: number;
}

export interface SkillRepo {
  evidence(
    playerId: string,
    skills: readonly SkillQuery[],
    windows: SkillWindows,
  ): Promise<SkillEvidenceRow[]>;
  levels(playerId: string): Promise<{ skill: string; level: number }[]>;
  /** Upserts each level; `updated_at` moves only when the level changes. */
  saveLevels(playerId: string, levels: readonly { skill: string; level: number }[]): Promise<void>;
  badges(playerId: string): Promise<{ key: string; earnedAt: Date }[]>;
  /** The badges earned by this call: a badge already earned keeps its date and is left out. */
  addBadges(playerId: string, keys: readonly string[]): Promise<{ key: string; earnedAt: Date }[]>;
  /** An analysed game without a blunder of the player's. */
  cleanGame(playerId: string): Promise<boolean>;
  /** The estimate from games, and the puzzle rating that seeds it. */
  playRating(
    playerId: string,
  ): Promise<{ play: PlayRatingRow | null; puzzle: PlayRatingRow | null }>;
  /** Reads and saves the estimate under the player's row lock, so two games ending together both count. */
  updatePlayRating(
    playerId: string,
    change: (current: {
      play: PlayRatingRow | null;
      puzzle: PlayRatingRow | null;
    }) => PlayRatingRow,
  ): Promise<PlayRatingRow>;
}

// Ten moves each: a game resigned at once has no blunder but shows nothing.
const CLEAN_GAME_MIN_PLIES = 20;

export function skillRepo(db: Db): SkillRepo {
  return {
    async evidence(playerId, skills, windows) {
      const lessonIds = skills.flatMap((s) => s.lessonIds);
      const passed = new Set(
        lessonIds.length === 0
          ? []
          : (
              await db
                .select({ id: lessonProgress.lessonId })
                .from(lessonProgress)
                .where(
                  and(
                    eq(lessonProgress.playerId, playerId),
                    inArray(lessonProgress.lessonId, lessonIds),
                    isNotNull(lessonProgress.passedAt),
                  ),
                )
            ).map((r) => r.id),
      );

      const recentGames = db
        .select({ id: games.id })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.analysisStatus, 'done')))
        .orderBy(desc(games.playedAt))
        .limit(windows.games);
      const tags = await db
        .select({ tags: mistakeContexts.motifTags })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .where(and(eq(mistakes.playerId, playerId), inArray(mistakes.gameId, recentGames)));

      return Promise.all(
        skills.map(async (skill) => {
          let puzzles = { solved: 0, tried: 0 };
          if (skill.themes.length > 0) {
            const latest = db
              .select({ success: puzzleAttempts.success })
              .from(puzzleAttempts)
              .innerJoin(lichessPuzzles, eq(lichessPuzzles.id, puzzleAttempts.puzzleId))
              .where(
                and(
                  eq(puzzleAttempts.playerId, playerId),
                  eq(puzzleAttempts.source, 'lichess'),
                  arrayOverlaps(lichessPuzzles.themes, [...skill.themes]),
                ),
              )
              .orderBy(desc(puzzleAttempts.at))
              .limit(windows.puzzles)
              .as('latest');
            const [row] = await db
              .select({
                solved: sql<number>`count(*) filter (where ${latest.success})`.mapWith(Number),
                tried: sql<number>`count(*)`.mapWith(Number),
              })
              .from(latest);
            puzzles = { solved: row?.solved ?? 0, tried: row?.tried ?? 0 };
          }
          return {
            key: skill.key,
            lessons: {
              passed: skill.lessonIds.filter((id) => passed.has(id)).length,
              total: skill.lessonIds.length,
            },
            puzzles,
            mistakes: tags.filter((m) => m.tags.some((t) => skill.themes.includes(t))).length,
          };
        }),
      );
    },
    levels: (playerId) =>
      db
        .select({ skill: playerSkills.skill, level: playerSkills.level })
        .from(playerSkills)
        .where(eq(playerSkills.playerId, playerId)),
    async saveLevels(playerId, levels) {
      if (levels.length === 0) return;
      await db
        .insert(playerSkills)
        .values(levels.map((l) => ({ playerId, ...l })))
        .onConflictDoUpdate({
          target: [playerSkills.playerId, playerSkills.skill],
          set: { level: sql`excluded.level`, updatedAt: sql`now()` },
          setWhere: sql`${playerSkills.level} <> excluded.level`,
        });
    },
    badges: (playerId) =>
      db
        .select({ key: badges.key, earnedAt: badges.earnedAt })
        .from(badges)
        .where(eq(badges.playerId, playerId))
        .orderBy(badges.earnedAt, badges.key),
    async addBadges(playerId, keys) {
      if (keys.length === 0) return [];
      return db
        .insert(badges)
        .values(keys.map((key) => ({ playerId, key })))
        .onConflictDoNothing()
        .returning({ key: badges.key, earnedAt: badges.earnedAt });
    },
    async cleanGame(playerId) {
      const blunder = db
        .select({ one: sql`1` })
        .from(mistakes)
        .where(and(eq(mistakes.gameId, games.id), eq(mistakes.classification, 'blunder')));
      const rows = await db
        .select({ id: games.id })
        .from(games)
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.analysisStatus, 'done'),
            notExists(blunder),
            sql`(select count(*) from ${analyses} where ${analyses.gameId} = ${games.id}) >= ${CLEAN_GAME_MIN_PLIES}`,
          ),
        )
        .limit(1);
      return rows.length > 0;
    },
    playRating: (playerId) => readPlayRating(db, playerId),
    updatePlayRating: (playerId, change) =>
      db.transaction(async (tx) => {
        // The players row exists even before the first estimate, so it serialises the first game too.
        await tx
          .select({ id: players.id })
          .from(players)
          .where(eq(players.id, playerId))
          .for('no key update');
        const rating = change(await readPlayRating(tx, playerId));
        await tx
          .insert(playRatings)
          .values({ playerId, ...rating })
          .onConflictDoUpdate({
            target: playRatings.playerId,
            set: { ...rating, updatedAt: sql`now()` },
          });
        return rating;
      }),
  };
}

const ratingColumns = (t: typeof playRatings | typeof puzzleRatings) => ({
  rating: t.rating,
  deviation: t.deviation,
  volatility: t.volatility,
  games: t.games,
});

async function readPlayRating(
  db: Pick<Db, 'select'>,
  playerId: string,
): Promise<{ play: PlayRatingRow | null; puzzle: PlayRatingRow | null }> {
  const [[play], [puzzle]] = await Promise.all([
    db
      .select(ratingColumns(playRatings))
      .from(playRatings)
      .where(eq(playRatings.playerId, playerId)),
    db
      .select(ratingColumns(puzzleRatings))
      .from(puzzleRatings)
      .where(eq(puzzleRatings.playerId, playerId)),
  ]);
  return { play: play ?? null, puzzle: puzzle ?? null };
}
