import { sql } from 'drizzle-orm';
import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const players = pgTable(
  'players',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** chess.com username, always stored lowercase. */
    chesscomUsername: text().notNull(),
    lichessUsername: text(),
    language: text().notNull().default('en'),
    /** The device's IANA zone: training days follow the player's own calendar. */
    timeZone: text(),
    streakRule: text({ enum: ['any', 'full'] })
      .notNull()
      .default('any'),
    lastSyncAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [uniqueIndex('players_chesscom_username_key').on(t.chesscomUsername)],
);

export const deviceTokens = pgTable(
  'device_tokens',
  {
    /** SHA-256 of the token; the token itself is only known to the device. */
    tokenHash: text().primaryKey(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('device_tokens_player_id_idx').on(t.playerId)],
);

export const playerProfiles = pgTable('player_profiles', {
  playerId: uuid()
    .primaryKey()
    .references(() => players.id, { onDelete: 'cascade' }),
  data: jsonb().notNull(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;
