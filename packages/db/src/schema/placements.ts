import { index, integer, jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';
import { players } from './players.js';

/** Every placement check a player finished; the newest one counts. */
export const placements = pgTable(
  'placements',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    answers: jsonb().notNull(),
    result: jsonb().notNull(),
    finishedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('placements_player_id_idx').on(t.playerId, t.finishedAt)],
);
