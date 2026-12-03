import {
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
import { games } from './games.js';
import { players } from './players.js';

const reviewColumns = {
  status: text({ enum: ['new', 'repeated', 'improving', 'fixed'] })
    .notNull()
    .default('new'),
  timesSeen: integer().notNull().default(0),
  timesFixed: integer().notNull().default(0),
  /** The FSRS card; null until the first attempt. */
  card: jsonb(),
  nextDueAt: timestamp({ withTimezone: true }),
};

/** A move in the player's own game that threw away the tablebase result. */
export const endgameMistakes = pgTable(
  'endgame_mistakes',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    ply: integer().notNull(),
    fen: text().notNull(),
    played: text().notNull(),
    best: text().notNull(),
    /** The tablebase result for the player before the move, and after it. */
    before: text({ enum: ['win', 'draw'] }).notNull(),
    after: text({ enum: ['draw', 'loss'] }).notNull(),
    pieces: integer().notNull(),
    ...reviewColumns,
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('endgame_mistakes_game_ply_key').on(t.gameId, t.ply),
    index('endgame_mistakes_player_due_idx').on(t.playerId, t.nextDueAt),
  ],
);

/** The curriculum lessons a player has played. */
export const endgameLessons = pgTable(
  'endgame_lessons',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    lessonId: text().notNull(),
    ...reviewColumns,
    completedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.lessonId] }),
    index('endgame_lessons_player_due_idx').on(t.playerId, t.nextDueAt),
  ],
);
