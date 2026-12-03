import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { players } from './players.js';

/** Puzzles from the Lichess puzzle database (CC0), only the well-liked ones. */
export const lichessPuzzles = pgTable(
  'lichess_puzzles',
  {
    id: text().primaryKey(),
    fen: text().notNull(),
    /** The first move is the opponent's; the player answers from the second. */
    moves: text().array().notNull(),
    rating: integer().notNull(),
    ratingDeviation: integer().notNull(),
    popularity: integer().notNull(),
    plays: integer().notNull(),
    themes: text().array().notNull(),
    openingTags: text().array().notNull().default([]),
    /** When the import that last saw it started; older rows left the dump. */
    importedAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [
    index('lichess_puzzles_themes_idx').using('gin', t.themes),
    index('lichess_puzzles_rating_idx').on(t.rating),
  ],
);

/** The player's Glicko-2 rating on Lichess puzzles. */
export const puzzleRatings = pgTable('puzzle_ratings', {
  playerId: uuid()
    .primaryKey()
    .references(() => players.id, { onDelete: 'cascade' }),
  rating: real().notNull(),
  deviation: real().notNull(),
  volatility: real().notNull(),
  games: integer().notNull().default(0),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

/** The Lichess puzzles a player has tried; a failed one comes back on its FSRS card. */
export const lichessPuzzleReviews = pgTable(
  'lichess_puzzle_reviews',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    puzzleId: text()
      .notNull()
      .references(() => lichessPuzzles.id, { onDelete: 'cascade' }),
    status: text({ enum: ['new', 'repeated', 'improving', 'fixed'] })
      .notNull()
      .default('new'),
    timesSeen: integer().notNull().default(0),
    timesFixed: integer().notNull().default(0),
    card: jsonb(),
    /** Null when it was solved on the first try: it does not come back. */
    nextDueAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.puzzleId] }),
    index('lichess_puzzle_reviews_due_idx').on(t.playerId, t.nextDueAt),
  ],
);
