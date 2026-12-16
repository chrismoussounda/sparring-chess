import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const sessions = pgTable(
  'sessions',
  {
    sid: text().primaryKey(),
    data: jsonb().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [index('sessions_expires_at_idx').on(t.expiresAt)],
);

/**
 * Bumped to sign an account out of every session at once. No foreign key: deleting an account bumps
 * its epoch afterwards, to sign out its other sessions.
 */
export const sessionEpochs = pgTable('session_epochs', {
  accountId: uuid().primaryKey(),
  epoch: integer().notNull().default(0),
});

/** Short-lived counters and cached answers (the coach's budget and cache). */
export const keyValues = pgTable(
  'key_values',
  {
    key: text().primaryKey(),
    value: text().notNull(),
    /** Null keeps the entry until it is given an expiry. */
    expiresAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('key_values_expires_at_idx').on(t.expiresAt)],
);
