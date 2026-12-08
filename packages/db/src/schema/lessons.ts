import { index, integer, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { reviewColumns } from './endgames.js';
import { players } from './players.js';

export const lessonProgress = pgTable(
  'lesson_progress',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    lessonId: text().notNull(),
    best: integer().notNull(),
    attempts: integer().notNull().default(0),
    passedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.lessonId] })],
);

/** Runs played offline that the server already took, so a resent queue counts them once. */
export const learnSyncs = pgTable(
  'learn_syncs',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    syncId: uuid().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.syncId] })],
);

export const lessonPositions = pgTable(
  'lesson_positions',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    lessonId: text().notNull(),
    idx: integer().notNull(),
    ...reviewColumns,
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.lessonId, t.idx] }),
    index('lesson_positions_player_due_idx').on(t.playerId, t.nextDueAt),
  ],
);
