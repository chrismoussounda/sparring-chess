import { asc, eq, getTableColumns } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../client.js';
import { campCards, campMoves, campPrograms, camps } from '../schema/camp.js';
import { endgameLessons, endgameMistakes } from '../schema/endgames.js';
import {
  analyses,
  coachMessages,
  games,
  imports,
  mistakeContexts,
  mistakes,
  moveReasons,
  opportunities,
  pitfallEncounters,
  puzzleAttempts,
  openingFixes,
  repertoireMoves,
  repertoireRemoved,
  revengeEncounters,
  thinkingRuns,
} from '../schema/games.js';
import { goals } from '../schema/goals.js';
import { lessonPositions, lessonProgress } from '../schema/lessons.js';
import { adaptiveLevels } from '../schema/adaptive.js';
import { guidedQuestions } from '../schema/guide.js';
import { badges, playerSkills, playRatings } from '../schema/skills.js';
import { visionScores } from '../schema/vision.js';
import { placements } from '../schema/placements.js';
import { playerProfiles, players } from '../schema/players.js';
import { lichessPuzzleReviews, puzzleRatings } from '../schema/puzzles.js';
import { botGames, dailyPlans, trainingDays } from '../schema/training.js';

export const EXPORT_FORMAT = 'sparring-export';
export const EXPORT_VERSION = 1;

export interface PlayerExport {
  format: typeof EXPORT_FORMAT;
  version: typeof EXPORT_VERSION;
  exportedAt: string;
  player: Record<string, unknown>;
  tables: Record<string, unknown[]>;
}

export interface ExportRepo {
  pgn(playerId: string): Promise<string>;
  /** Everything else the player owns; the games without their PGN, which `pgn` gives. */
  json(playerId: string): Promise<PlayerExport>;
}

type PlayerTable = PgTable & { playerId: PgColumn };

export const PLAYER_TABLES = {
  player_profiles: playerProfiles,
  imports,
  puzzle_ratings: puzzleRatings,
  mistakes,
  repertoire_moves: repertoireMoves,
  opening_fixes: openingFixes,
  repertoire_removed: repertoireRemoved,
  puzzle_attempts: puzzleAttempts,
  lichess_puzzle_reviews: lichessPuzzleReviews,
  bot_games: botGames,
  training_days: trainingDays,
  daily_plans: dailyPlans,
  goals,
  endgame_mistakes: endgameMistakes,
  endgame_lessons: endgameLessons,
  camp_cards: campCards,
  camps,
  camp_programs: campPrograms,
  camp_moves: campMoves,
  opportunities,
  pitfall_encounters: pitfallEncounters,
  revenge_encounters: revengeEncounters,
  thinking_runs: thinkingRuns,
  coach_messages: coachMessages,
  placements,
  adaptive_levels: adaptiveLevels,
  lesson_progress: lessonProgress,
  lesson_positions: lessonPositions,
  vision_scores: visionScores,
  guided_questions: guidedQuestions,
  player_skills: playerSkills,
  badges,
  play_ratings: playRatings,
} satisfies Record<string, PlayerTable>;

// Secrets, and positions rebuilt from the games.
export const PRIVATE_PLAYER_TABLES = [
  'device_tokens',
  'verification_codes',
  'game_positions',
  'learn_syncs',
] as const;

function without<T extends object, K extends keyof T>(columns: T, key: K): Omit<T, K> {
  const rest = { ...columns };
  delete rest[key];
  return rest;
}

export function exportRepo(db: Db): ExportRepo {
  return {
    async pgn(playerId) {
      const rows = await db
        .select({ pgn: games.pgn })
        .from(games)
        .where(eq(games.playerId, playerId))
        .orderBy(asc(games.playedAt));
      return rows.map((r) => `${r.pgn.trim()}\n`).join('\n');
    },

    async json(playerId) {
      const playerColumns = without(getTableColumns(players), 'accountId');
      const gameColumns = without(getTableColumns(games), 'pgn');
      const [player] = await db.select(playerColumns).from(players).where(eq(players.id, playerId));
      if (!player) throw new Error(`unknown player ${playerId}`);
      const tables: Record<string, unknown[]> = {
        games: await db
          .select(gameColumns)
          .from(games)
          .where(eq(games.playerId, playerId))
          .orderBy(asc(games.playedAt)),
        analyses: await db
          .select(getTableColumns(analyses))
          .from(analyses)
          .innerJoin(games, eq(games.id, analyses.gameId))
          .where(eq(games.playerId, playerId))
          .orderBy(asc(games.playedAt), asc(analyses.ply)),
        mistake_contexts: await db
          .select(getTableColumns(mistakeContexts))
          .from(mistakeContexts)
          .innerJoin(mistakes, eq(mistakes.id, mistakeContexts.mistakeId))
          .where(eq(mistakes.playerId, playerId)),
        move_reasons: await db
          .select(getTableColumns(moveReasons))
          .from(moveReasons)
          .innerJoin(games, eq(games.id, moveReasons.gameId))
          .where(eq(games.playerId, playerId))
          .orderBy(asc(games.playedAt), asc(moveReasons.ply)),
      };
      for (const [name, table] of Object.entries(PLAYER_TABLES)) {
        tables[name] = await db.select().from(table).where(eq(table.playerId, playerId));
      }
      return {
        format: EXPORT_FORMAT,
        version: EXPORT_VERSION,
        exportedAt: new Date().toISOString(),
        player,
        tables,
      };
    },
  };
}
