import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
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

/** A camp, in progress or finished: the line reached and what was judged on the way there. */
export const camps = pgTable(
  'camps',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    /** The settings as one key, so the camp of the same settings is found whatever device made it. */
    plan: text().notNull(),
    color: text({ enum: ['white', 'black'] }).notNull(),
    opening: text(),
    elo: integer().notNull(),
    personality: text({ enum: ['human', 'limited'] }).notNull(),
    /** UCI moves from the start to the position the player is to move in, or to the game's end. */
    moves: jsonb().$type<string[]>().notNull(),
    /** The verdict and principles of each of the player's moves on that line. */
    judged: jsonb().$type<{ verdict: string; principles: string[] }[]>().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  // Not unique: two devices offline can each start the same camp, and a sync push must not fail.
  (t) => [index('camps_player_plan_idx').on(t.playerId, t.plan)],
);

/** An opening the player studies over several days, from one side. */
export const campPrograms = pgTable(
  'camp_programs',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    program: text().notNull(),
    rating: integer().notNull(),
    /** From the most met to the rarest; null until they are chosen. One value, so a sync never mixes two builds. */
    lines: jsonb().$type<{ position: string; uci: string; san: string; own: boolean }[]>(),
    understood: boolean().notNull().default(false),
    /** The stages finished once: they stay so when a card is missed or a new game is lost. */
    reached: integer().notNull().default(0),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.program] })],
);

/**
 * The cards of a programme's own moves, apart from the repertoire's: that one holds a single move
 * per position, and studying 1.d4 must not cost the player the 1.e4 they already trained.
 */
export const campMoves = pgTable(
  'camp_moves',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    program: text().notNull(),
    position: text().notNull(),
    uci: text().notNull(),
    card: jsonb().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.program, t.position, t.uci] })],
);
