import { integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { players } from './players.js';

export const adaptiveLevels = pgTable('adaptive_levels', {
  playerId: uuid()
    .primaryKey()
    .references(() => players.id, { onDelete: 'cascade' }),
  rating: integer().notNull(),
  wins: integer().notNull().default(0),
  losses: integer().notNull().default(0),
  streak: integer().notNull().default(0),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
