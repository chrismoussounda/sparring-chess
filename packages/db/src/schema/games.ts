import {
  boolean,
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
import { sql } from 'drizzle-orm';
import { players } from './players.js';

export const imports = pgTable(
  'imports',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    source: text({ enum: ['chesscom', 'lichess'] }).notNull(),
    username: text().notNull(),
    doneArchives: text().array().notNull().default([]),
    /** ETag of the last archive fetched, sent back as If-None-Match. */
    etags: jsonb().$type<Record<string, string>>().notNull().default({}),
    /** When the newest imported Lichess game ended. */
    lastGameAt: timestamp({ withTimezone: true }),
    /** When the oldest imported Lichess game started. */
    oldestGameAt: timestamp({ withTimezone: true }),
    /** Nothing older is left to import from Lichess. */
    complete: boolean().notNull().default(false),
    /** The site's current rating per time class, from the player's profile there. */
    ratings: jsonb().$type<Partial<Record<string, number>>>(),
    ratingsAt: timestamp({ withTimezone: true }),
    status: text({ enum: ['idle', 'running', 'failed'] })
      .notNull()
      .default('idle'),
    error: text(),
    lastSyncAt: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.source] })],
);

export const games = pgTable(
  'games',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    source: text({ enum: ['app', 'chesscom', 'lichess', 'pgn'] }).notNull(),
    /** The source's own game id or URL; a hash of the PGN for uploads. */
    externalId: text().notNull(),
    pgn: text().notNull(),
    white: text().notNull(),
    black: text().notNull(),
    whiteRating: integer(),
    blackRating: integer(),
    result: text().notNull(),
    timeControl: text(),
    timeClass: text(),
    playedAt: timestamp({ withTimezone: true }).notNull(),
    openingEco: text(),
    openingName: text(),
    myColor: text({ enum: ['white', 'black'] }).notNull(),
    analysisStatus: text({ enum: ['pending', 'running', 'done', 'failed'] })
      .notNull()
      .default('pending'),
    whiteAccuracy: real(),
    blackAccuracy: real(),
    analysedAt: timestamp({ withTimezone: true }),
    reviewedAt: timestamp({ withTimezone: true }),
    positionsIndexed: boolean().notNull().default(false),
    endgamesScanned: boolean().notNull().default(false),
    endgameScanFailures: integer().notNull().default(0),
    /** One of a new player's first ten online games: the review comments every mistake. */
    firstOnline: boolean().notNull().default(false),
    /** The coach's three things by language, cached: one sentence each, costliest first. */
    threeThings: jsonb().$type<Record<string, { texts: string[]; at: string; source?: 'facts' }>>(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('games_player_source_external_key').on(t.playerId, t.source, t.externalId),
    index('games_player_played_at_idx').on(t.playerId, t.playedAt.desc()),
    index('games_player_status_idx').on(t.playerId, t.analysisStatus),
  ],
);

export const gamePositions = pgTable(
  'game_positions',
  {
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    ply: integer().notNull(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    /** FEN without move counters, so transpositions meet. */
    position: text().notNull(),
    moveUci: text().notNull(),
    moveSan: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.gameId, t.ply] }),
    index('game_positions_player_position_idx').on(t.playerId, t.position),
  ],
);

export const repertoireMoves = pgTable(
  'repertoire_moves',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    color: text({ enum: ['white', 'black'] }).notNull(),
    /** FEN without move counters, so transpositions share their moves. */
    position: text().notNull(),
    uci: text().notNull(),
    san: text().notNull(),
    own: boolean().notNull(),
    /** The FSRS card of an own move; null until it is first drilled. */
    card: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.playerId, t.color, t.position, t.uci] }),
    uniqueIndex('repertoire_moves_one_own_key')
      .on(t.playerId, t.color, t.position)
      .where(sql`${t.own}`),
  ],
);

export const openingFixes = pgTable(
  'opening_fixes',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    color: text({ enum: ['white', 'black'] }).notNull(),
    position: text().notNull(),
    line: text().array().notNull(),
    habitUci: text().notNull(),
    habitSan: text().notNull(),
    fixUci: text().notNull(),
    fixSan: text().notNull(),
    card: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    dismissedAt: timestamp({ withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.color, t.position] })],
);

/** Moves the player deleted from their repertoire, which the rebuild after an import leaves out. */
export const repertoireRemoved = pgTable(
  'repertoire_removed',
  {
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    color: text({ enum: ['white', 'black'] }).notNull(),
    position: text().notNull(),
    uci: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.playerId, t.color, t.position, t.uci] })],
);

export const analyses = pgTable(
  'analyses',
  {
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** 1 for White's first move. */
    ply: integer().notNull(),
    fen: text().notNull(),
    moveUci: text().notNull(),
    /** Best score before the move, from White's side. */
    evalCp: integer(),
    mate: integer(),
    bestMove: text(),
    pv: text().array().notNull().default([]),
    multipv: jsonb().notNull(),
    classification: text().notNull(),
    winBefore: real().notNull(),
    winAfter: real().notNull(),
    depth: integer().notNull(),
    clockMs: integer(),
    note: jsonb(),
    explanation: jsonb(),
    /** Maia probabilities of the played and the engine's moves, a little above the mover's level. */
    human: jsonb().$type<Record<string, number>>(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.ply] })],
);

export const mistakes = pgTable(
  'mistakes',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    ply: integer().notNull(),
    fen: text().notNull(),
    played: text().notNull(),
    best: text().notNull(),
    bestLine: text().array().notNull(),
    classification: text().notNull(),
    drop: real().notNull(),
    missedMotifs: text().array().notNull().default([]),
    allowedMotifs: text().array().notNull().default([]),
    phase: text({ enum: ['opening', 'middlegame', 'endgame'] }).notNull(),
    /** The player's clock was under 10% of the starting time. */
    timeTrouble: boolean().notNull().default(false),
    puzzle: jsonb(),
    reviewedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('mistakes_game_ply_key').on(t.gameId, t.ply),
    index('mistakes_player_id_idx').on(t.playerId),
  ],
);

export const mistakeContexts = pgTable(
  'mistake_contexts',
  {
    mistakeId: uuid()
      .primaryKey()
      .references(() => mistakes.id, { onDelete: 'cascade' }),
    openingMoves: text().array().notNull(),
    /** Pawn bitboards as decimal strings (64-bit). */
    whitePawns: text().notNull(),
    blackPawns: text().notNull(),
    materialSig: text().notNull(),
    phase: text().notNull(),
    motifTags: text().array().notNull().default([]),
    familyId: text().notNull(),
    status: text({ enum: ['new', 'repeated', 'improving', 'fixed'] })
      .notNull()
      .default('new'),
    timesSeen: integer().notNull().default(1),
    timesFixed: integer().notNull().default(0),
    nextDueAt: timestamp({ withTimezone: true }),
    /** The FSRS card of the mistake's puzzle; null until its first attempt. */
    card: jsonb(),
  },
  (t) => [index('mistake_contexts_family_id_idx').on(t.familyId)],
);

export const puzzleAttempts = pgTable(
  'puzzle_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    source: text({
      enum: ['mistake', 'lichess', 'opening', 'chance', 'endgame', 'camp'],
    }).notNull(),
    puzzleId: text().notNull(),
    success: boolean().notNull(),
    timeMs: integer().notNull(),
    hints: integer().notNull().default(0),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('puzzle_attempts_player_puzzle_idx').on(t.playerId, t.puzzleId),
    index('puzzle_attempts_player_at_idx').on(t.playerId, t.at),
  ],
);

export const coachMessages = pgTable(
  'coach_messages',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    gameId: uuid().references(() => games.id, { onDelete: 'cascade' }),
    ply: integer(),
    role: text({ enum: ['summary', 'comment', 'answer'] }).notNull(),
    text: text().notNull(),
    lang: text().notNull(),
    /** A comment's tone, plus `-simple` for simple words: each setting gets its own comment. */
    style: text().notNull().default('neutral'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('coach_messages_game_idx').on(t.gameId, t.role),
    uniqueIndex('coach_messages_comment_idx')
      .on(t.gameId, t.ply, t.lang, t.style)
      .where(sql`${t.role} = 'comment'`),
  ],
);

export const engineCache = pgTable('engine_cache', {
  /** `${depth}|${multipv}|${fen without move counters}` */
  key: text().primaryKey(),
  result: jsonb().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type Game = typeof games.$inferSelect;
export type NewGame = typeof games.$inferInsert;
export type Analysis = typeof analyses.$inferSelect;
export type Mistake = typeof mistakes.$inferSelect;

export const opportunities = pgTable(
  'opportunities',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    /** The live game; such games are not stored, so there is nothing to reference. */
    sessionId: uuid().notNull(),
    ply: integer().notNull(),
    /** The position after the gift, the player to move. */
    fen: text().notNull(),
    offeredMove: text().notNull(),
    expectedReply: text().notNull(),
    theme: text().notNull(),
    gain: real().notNull(),
    findProbability: real(),
    naturalness: real(),
    level: text({ enum: ['beginner', 'normal'] }).notNull(),
    /** Null until the player answers. */
    taken: boolean(),
    /** The player's move when they let the chance go. */
    played: text(),
    /** A missed chance's puzzle, as `mistakes.puzzle`. */
    puzzle: jsonb(),
    status: text({ enum: ['new', 'repeated', 'improving', 'fixed'] })
      .notNull()
      .default('new'),
    timesSeen: integer().notNull().default(0),
    timesFixed: integer().notNull().default(0),
    nextDueAt: timestamp({ withTimezone: true }),
    card: jsonb(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('opportunities_session_ply_key').on(t.sessionId, t.ply),
    index('opportunities_player_created_idx').on(t.playerId, t.createdAt.desc()),
  ],
);

export const revengeEncounters = pgTable(
  'revenge_encounters',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    mistakeId: uuid()
      .notNull()
      .references(() => mistakes.id, { onDelete: 'cascade' }),
    /** The live game, which is not stored. */
    sessionId: uuid().notNull(),
    ply: integer().notNull(),
    fen: text().notNull(),
    outcome: text({ enum: ['fixed', 'repeated'] }).notNull(),
    played: text().notNull(),
    helped: boolean().notNull().default(false),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // One per game: a takeback and a second try do not count twice.
    uniqueIndex('revenge_encounters_session_mistake_key').on(t.sessionId, t.mistakeId),
    index('revenge_encounters_player_at_idx').on(t.playerId, t.at.desc()),
  ],
);

export const thinkingRuns = pgTable(
  'thinking_runs',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    source: text({ enum: ['revenge', 'repeat', 'puzzle', 'chance', 'blunder'] }).notNull(),
    fen: text().notNull(),
    /** Step → score from 0 to 1, null when skipped; steps the faded routine left out are absent. */
    scores: jsonb().notNull(),
    /** The whole routine was shown, not a faded one. */
    guided: boolean().notNull(),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('thinking_runs_player_at_idx').on(t.playerId, t.at.desc())],
);

/** Shared by every player who reaches the position at that rating. */
export const pitfalls = pgTable(
  'pitfalls',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** FEN without move counters, so transpositions meet. */
    position: text().notNull(),
    rating: integer().notNull(),
    games: integer().notNull(),
    best: text(),
    /** The common moves that lose, most common first. */
    moves: jsonb().notNull(),
    scannedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('pitfalls_position_rating_key').on(t.position, t.rating)],
);

export const pitfallEncounters = pgTable(
  'pitfall_encounters',
  {
    id: uuid().primaryKey().defaultRandom(),
    playerId: uuid()
      .notNull()
      .references(() => players.id, { onDelete: 'cascade' }),
    pitfallId: uuid()
      .notNull()
      .references(() => pitfalls.id, { onDelete: 'cascade' }),
    /** The live game, which is not stored. */
    sessionId: uuid().notNull(),
    ply: integer().notNull(),
    fen: text().notNull(),
    outcome: text({ enum: ['fixed', 'repeated'] }).notNull(),
    played: text().notNull(),
    helped: boolean().notNull().default(false),
    at: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('pitfall_encounters_session_pitfall_key').on(t.sessionId, t.pitfallId),
    index('pitfall_encounters_player_at_idx').on(t.playerId, t.at.desc()),
  ],
);

/** Why the player said they chose a move, before playing it, and the coach's answer. */
export const moveReasons = pgTable(
  'move_reasons',
  {
    gameId: uuid()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    ply: integer().notNull(),
    text: text().notNull(),
    comment: text().notNull(),
    verdict: jsonb().$type<{ class: string; best: string | null }>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.gameId, t.ply] })],
);
