import { boolean, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { players } from './players.js';

export const guidedQuestions = pgTable(
  'guided_questions',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['attacked', 'free', 'king', 'threat'] }).notNull(),
    correct: boolean().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('guided_questions_player_kind_at_idx').on(t.playerId, t.kind, t.at.desc())],
);
