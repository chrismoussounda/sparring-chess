import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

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
