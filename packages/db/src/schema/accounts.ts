import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/** Optional: guests play with a device token, an account keeps progress across devices. */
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
    /** The account's own Anthropic key, sealed by the API (AES-256-GCM); never stored in clear. */
    coachKey: text(),
    /** The key's last four characters, to show which key is saved. */
    coachKeyHint: text(),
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

export type Account = typeof accounts.$inferSelect;
