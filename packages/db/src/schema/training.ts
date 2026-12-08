import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { players } from './players.js';

/** Finished games against the bot by a known player; the games themselves are not stored. */
export const botGames = pgTable(
  'bot_games',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    sessionId: uuid().notNull(),
    result: text({ enum: ['win', 'draw', 'loss'] }).notNull(),
    reason: text().notNull(),
    plies: integer().notNull(),
    revenge: boolean().notNull(),
    opportunity: boolean().notNull(),
    imitate: boolean().notNull(),
    /** Blunder warnings the beginner coach gave; null when it could not watch (offline). */
    warnings: integer(),
    endedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('bot_games_session_key').on(t.sessionId),
    index('bot_games_player_ended_idx').on(t.playerId, t.endedAt),
  ],
);

/** The plan built on the player's first visit of their day, kept as it was then. */
export const dailyPlans = pgTable(
  'daily_plans',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    items: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.day] })],
);

export const trainingDays = pgTable(
  'training_days',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    items: integer().notNull(),
    planDone: boolean().notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.day] })],
);
