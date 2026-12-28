import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

export const accounts = pgTable(
  'accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Stored lowercase. */
    email: text(),
    /** argon2id; null for an account that only signs in with Google or Lichess. */
    passwordHash: text(),
    emailVerifiedAt: timestamp({ withTimezone: true }),
    googleSub: text(),
    lichessId: text(),
    /** The account's own OpenAI-compatible key, sealed by the API (AES-256-GCM). */
    coachKey: text(),
    /** The key's last four characters, to show which key is saved. */
    coachKeyHint: text(),
    coachBaseUrl: text(),
    coachModelFast: text(),
    coachModelDeep: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => sql`now()`),
  },
  (t) => [
    uniqueIndex('accounts_email_key').on(t.email),
    uniqueIndex('accounts_google_sub_key').on(t.googleSub),
    uniqueIndex('accounts_lichess_id_key').on(t.lichessId),
  ],
);

export const emailTokens = pgTable(
  'email_tokens',
  {
    /** SHA-256 of the token sent by mail. */
    tokenHash: text().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['verify', 'reset', 'email'] }).notNull(),
    /** For an `email` token: the new address it confirms, stored lowercase. */
    email: text(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index('email_tokens_account_id_idx').on(t.accountId)],
);

/** Handed to the desktop app through the browser, then exchanged once for an app connection. */
export const appCodes = pgTable(
  'app_codes',
  {
    codeHash: text().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** PKCE S256: only the app that asked knows the verifier. */
    challenge: text().notNull(),
    name: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index('app_codes_account_id_idx').on(t.accountId)],
);

/** A desktop app that syncs with the account and uses its coach. */
export const appConnections = pgTable(
  'app_connections',
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    /** SHA-256 of the token; the token itself is only known to the app. */
    tokenHash: text().notNull(),
    name: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('app_connections_token_hash_key').on(t.tokenHash),
    index('app_connections_account_id_idx').on(t.accountId),
  ],
);

export type Account = typeof accounts.$inferSelect;
