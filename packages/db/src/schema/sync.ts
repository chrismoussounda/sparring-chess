import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  customType,
  index,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { accounts } from './accounts.js';

const xid8 = customType<{ data: string; driverData: string }>({ dataType: () => 'xid8' });

export const syncSeq = pgSequence('sync_seq');

/**
 * One entry per synced row, filled by the `sync_track` triggers. A deleted row keeps its entry as a
 * tombstone. Pulls page by `(xid, seq)` and stop below the oldest running transaction, so a change
 * that commits late is never skipped.
 */
export const syncChanges = pgTable(
  'sync_changes',
  {
    tableName: text().notNull(),
    rowKey: jsonb().$type<Record<string, unknown>>().notNull(),
    playerId: uuid().notNull(),
    // Kept from the player at write time, so a deleted player's tombstones still reach its account.
    accountId: uuid(),
    deleted: boolean().notNull().default(false),
    changedAt: timestamp({ withTimezone: true }).notNull(),
    originDevice: text(),
    xid: xid8()
      .notNull()
      .default(sql`pg_current_xact_id()`),
    seq: bigint({ mode: 'number' })
      .notNull()
      .default(sql`nextval('sync_seq')`),
  },
  (t) => [
    primaryKey({ columns: [t.tableName, t.rowKey] }),
    index('sync_changes_xid_seq_idx').on(t.xid, t.seq),
  ],
);

/** A sync gave a player of this computer another handle, or merged it into that player. */
export interface HandleRename {
  from: string;
  to: string;
  at: string;
}

/** On the desktop app: how far it got with each online account it was connected to. */
export const onlineSync = pgTable('online_sync', {
  accountId: uuid()
    .primaryKey()
    .references(() => accounts.id, { onDelete: 'cascade' }),
  /** How the website knows this app's own rows, so as not to send them back. */
  device: uuid().notNull().defaultRandom(),
  pullCursor: text(),
  pushCursor: text(),
  backupAt: timestamp({ withTimezone: true }),
  /** When the player agreed to the first sync. */
  acceptedAt: timestamp({ withTimezone: true }),
  /** Each player's handle when the pass started, by id. */
  handles: jsonb().$type<Record<string, string>>().notNull().default({}),
  renames: jsonb().$type<HandleRename[]>().notNull().default([]),
  /** Until then the app keeps to its own players: the first sync is not complete. */
  mergedAt: timestamp({ withTimezone: true }),
  syncedAt: timestamp({ withTimezone: true }),
});
