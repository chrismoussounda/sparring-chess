import { sql } from 'drizzle-orm';
import {
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts.js';

export const players = pgTable(
  'players',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** The URL key, lowercase: the chess.com username, or a name with a dot and a suffix. */
    handle: text().notNull(),
    /** Lowercase; null for a player who started on Sparring and has not linked chess.com. */
    chesscomUsername: text(),
    lichessUsername: text(),
    origin: text({ enum: ['chesscom', 'sparring'] })
      .notNull()
      .default('chesscom'),
    displayName: text().notNull(),
    level: text({ enum: ['new', 'standard'] })
      .notNull()
      .default('standard'),
    language: text().notNull().default('en'),
    /** The device's IANA zone: training days follow the player's own calendar. */
    timeZone: text(),
    streakRule: text({ enum: ['any', 'full'] })
      .notNull()
      .default('any'),
    lastSyncAt: timestamp({ withTimezone: true }),
    /** Once set, only this account can change the player; devices can only view. */
    accountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
    /** When the chess.com profile showed the account's code. */
    verifiedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    uniqueIndex('players_handle_key').on(t.handle),
    uniqueIndex('players_chesscom_username_key').on(t.chesscomUsername),
    index('players_account_id_idx').on(t.accountId),
  ],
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

/** The code an account asks the player to put in their chess.com Location field. */
// One code per account and player, so a second account asking cannot wipe the first one's code.
export const verificationCodes = pgTable(
  'verification_codes',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    code: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.accountId] })],
);

export type Player = typeof players.$inferSelect;
export type NewPlayer = typeof players.$inferInsert;
