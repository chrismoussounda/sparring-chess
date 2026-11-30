import { sql } from 'drizzle-orm';
import { pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const players = pgTable(
  'players',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** chess.com username, always stored lowercase. */
    chesscomUsername: text().notNull(),
    language: text().notNull().default('en'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [uniqueIndex('players_chesscom_username_key').on(t.chesscomUsername)],
);

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;
