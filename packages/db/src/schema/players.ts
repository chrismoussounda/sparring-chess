import { sql } from 'drizzle-orm';
import {
  boolean,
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
import { accounts } from './accounts.js';

export const players = pgTable(
  'players',
  {
    id: uuid().primaryKey().defaultRandom(),
    handle: text().notNull(),
    chesscomUsername: text(),
    lichessUsername: text(),
    /** When the player last linked or unlinked the site: a sync then knows an unlink from an old copy. */
    chesscomLinkedAt: timestamp({ withTimezone: true }),
    lichessLinkedAt: timestamp({ withTimezone: true }),
    origin: text({ enum: ['chesscom', 'sparring'] })
      .notNull()
      .default('chesscom'),
    displayName: text().notNull(),
    level: text({ enum: ['new', 'standard'] })
      .notNull()
      .default('standard'),
    language: text().notNull().default('en'),
    /** How much the beginner coach warns before a blunder: 3 most, 0 never. */
    coachSupport: integer().notNull().default(0),
    /** When the support last changed: only games after it count towards fading it. */
    coachSupportAt: timestamp({ withTimezone: true }),
    /** The support faded to off during Learning, so home offers the full coach until answered. */
    levelUp: boolean().notNull().default(false),
    /** The device's IANA zone: training days follow the player's own calendar. */
    timeZone: text(),
    streakRule: text({ enum: ['any', 'full'] })
      .notNull()
      .default('any'),
    lastSyncAt: timestamp({ withTimezone: true }),
    /** Once set, only this account can change the player; devices can only view. */
    accountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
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
