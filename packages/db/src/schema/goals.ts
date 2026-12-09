import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { players } from './players.js';

export const goals = pgTable(
  'goals',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    kind: text({
      enum: [
        'rating',
        'clean-games',
        'puzzles-week',
        'accuracy',
        'fix-mistakes',
        'games-played',
        'theme-puzzles',
        'lessons-passed',
        'adaptive-level',
      ],
    }).notNull(),
    target: integer().notNull(),
    params: jsonb().notNull().default({}),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    achievedAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index('goals_player_id_idx').on(t.playerId),
    uniqueIndex('goals_player_active_kind_key')
      .on(t.playerId, t.kind)
      .where(sql`${t.achievedAt} is null`),
  ],
);
