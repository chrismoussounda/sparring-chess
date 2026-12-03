import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

/** A player studied before a rematch; shared by everyone who scouts the same account. */
export const scoutedPlayers = pgTable(
  'scouted_players',
  {
    id: uuid().primaryKey().defaultRandom(),
    source: text({ enum: ['chesscom', 'lichess'] }).notNull(),
    /** Lowercase, as the sites match names. */
    username: text().notNull(),
    displayName: text(),
    depth: text({ enum: ['quick', 'standard', 'deep'] }).notNull(),
    status: text({ enum: ['queued', 'fetching', 'analysing', 'ready', 'failed'] }).notNull(),
    error: text(),
    ratings: jsonb().$type<Record<string, number>>().notNull().default({}),
    games: integer().notNull().default(0),
    style: jsonb(),
    report: jsonb(),
    requestedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    builtAt: timestamp({ withTimezone: true }),
  },
  (t) => [uniqueIndex('scouted_players_source_username_key').on(t.source, t.username)],
);

export const scoutGames = pgTable(
  'scout_games',
  {
    scoutId: uuid()
      .notNull()
      .references(() => scoutedPlayers.id, { onDelete: 'cascade' }),
    externalId: text().notNull(),
    playedAt: timestamp({ withTimezone: true }).notNull(),
    /** The scouted player's colour. */
    color: text({ enum: ['white', 'black'] }).notNull(),
    result: text({ enum: ['1-0', '0-1', '1/2-1/2'] }).notNull(),
    timeControl: text(),
    timeClass: text({ enum: ['bullet', 'blitz', 'rapid', 'classical', 'daily'] }),
    rating: integer(),
    opponent: text().notNull(),
    opponentRating: integer(),
    openingEco: text(),
    openingName: text(),
    pgn: text().notNull(),
    /** The scouted player's accuracy, from the site or from our engine pass. */
    accuracy: real(),
    /** White's evaluation in centipawns after each move, mates as ±10000. */
    evals: integer().array(),
    /** Move classes per ply, from a full analysis only. */
    classes: text().array(),
    evalSource: text({ enum: ['site', 'engine'] }),
    evalDepth: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.scoutId, t.externalId] }),
    index('scout_games_scout_played_idx').on(t.scoutId, t.playedAt),
  ],
);

/** The scouted player's opening tree: how often each move was played and how those games ended. */
export const scoutPositions = pgTable(
  'scout_positions',
  {
    scoutId: uuid()
      .notNull()
      .references(() => scoutedPlayers.id, { onDelete: 'cascade' }),
    /** The scouted player's colour in those games. */
    color: text({ enum: ['white', 'black'] }).notNull(),
    /** FEN without move counters, as in `game_positions`. */
    position: text().notNull(),
    uci: text().notNull(),
    san: text().notNull(),
    white: integer().notNull(),
    draws: integer().notNull(),
    black: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.scoutId, t.color, t.position, t.uci] })],
);
