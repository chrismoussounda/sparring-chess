import { index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { reviewColumns } from './endgames.js';
import { players } from './players.js';

/** A camp position to come back to: a reply the player studied, or one they answered badly. */
export const campCards = pgTable(
  'camp_cards',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    color: text({ enum: ['white', 'black'] }).notNull(),
    /** UCI moves from the start to the position, the opponent's reply last. */
    moves: jsonb().$type<string[]>().notNull(),
    fen: text().notNull(),
    opening: text(),
    elo: integer().notNull(),
    ...reviewColumns,
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Not unique: two devices offline can each save the same position, and a sync push must not fail.
    index('camp_cards_player_color_fen_idx').on(t.playerId, t.color, t.fen),
    index('camp_cards_player_due_idx').on(t.playerId, t.nextDueAt),
  ],
);
