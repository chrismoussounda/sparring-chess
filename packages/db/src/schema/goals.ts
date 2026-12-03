import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { players } from './players.js';

export const goals = pgTable(
  'goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    kind: text({
      enum: ['rating', 'clean-games', 'puzzles-week', 'accuracy', 'fix-mistakes'],
    }).notNull(),
    target: integer().notNull(),
    params: jsonb().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    achievedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index('goals_player_id_idx').on(t.playerId)],
);
