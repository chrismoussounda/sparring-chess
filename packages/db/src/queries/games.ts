import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../client.js';
import {
  analyses,
  coachMessages,
  games,
  mistakeContexts,
  mistakes,
  moveReasons,
  puzzleAttempts,
  type Analysis,
  type NewGame,
} from '../schema/games.js';
import { playerProfiles } from '../schema/players.js';

export interface MoveReasonRow {
  ply: number;
  text: string;
  comment: string;
  verdict: { class: string; best: string | null };
}

export interface GameListRow {
  id: string;
  source: 'app' | 'chesscom' | 'lichess' | 'pgn';
  white: string;
  black: string;
  whiteRating: number | null;
  blackRating: number | null;
  result: string;
  myColor: 'white' | 'black';
  timeControl: string | null;
  timeClass: string | null;
  playedAt: Date;
  openingEco: string | null;
  openingName: string | null;
  analysisStatus: 'pending' | 'running' | 'done' | 'failed';
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  firstOnline: boolean;
  mistakeCount: number;
}

export interface MistakeRow {
  id: string;
  gameId: string;
  ply: number;
  fen: string;
  played: string;
  best: string;
  bestLine: string[];
  classification: string;
  drop: number;
  phase: 'opening' | 'middlegame' | 'endgame';
  timeTrouble: boolean;
  missedMotifs: string[];
  allowedMotifs: string[];
  familyId: string;
  status: 'new' | 'repeated' | 'improving' | 'fixed';
  timesSeen: number;
  timesFixed: number;
}

export interface GameDetailRow extends Omit<GameListRow, 'mistakeCount'> {
  playerId: string;
  pgn: string;
  analyses: Analysis[];
  mistakes: MistakeRow[];
}

export interface PuzzleRow extends MistakeRow {
  puzzle: unknown;
  card: unknown;
  explanation: unknown;
  playedAt: Date;
  white: string;
  black: string;
}

export interface CommentRow {
  ply: number;
  text: string;
}

export interface SummaryRow {
  lessons: string[];
  createdAt: Date;
}

export interface ThreeRow extends SummaryRow {
  source: 'llm' | 'facts';
}

export interface SessionAttemptRow {
  puzzleId: string;
  gameId: string;
  ply: number;
  fen: string;
  white: string;
  black: string;
  playedAt: Date;
  missedMotifs: string[];
  success: boolean;
  hints: number;
  timeMs: number;
  at: Date;
  status: MistakeRow['status'];
  nextDueAt: Date | null;
}

export interface WeaknessPositionRow extends PuzzleRow {
  myColor: 'white' | 'black';
  nextDueAt: Date | null;
}

export interface WeaknessFilter {
  kind: string;
  key: string;
}

export interface PuzzleUpdate {
  success: boolean;
  timeMs: number;
  hints: number;
  status: MistakeRow['status'];
  timesFixed: number;
  card: unknown;
  nextDueAt: Date;
}

export interface PlayerRatingRow {
  rating: number;
  source: 'chesscom' | 'lichess';
  timeClass: string | null;
}

export interface GameRepo {
  list(
    playerId: string,
    options: { limit: number; before?: Date; source?: NewGame['source'] },
  ): Promise<GameListRow[]>;
  detail(gameId: string): Promise<GameDetailRow | null>;
  /** Returns how many rows were new. */
  insertGames(rows: NewGame[]): Promise<number>;
  replaceGame(row: NewGame): Promise<boolean>;
  /** Puts the player's failed games (or the one given) back in the queue; returns how many. */
  retryFailed(playerId: string, gameId?: string): Promise<number>;
  profile(playerId: string): Promise<unknown>;
  /** The player's rating in their latest rated game, of this time class when they have one. */
  playerRating(playerId: string, timeClass: string | null): Promise<PlayerRatingRow | null>;
  nextPuzzle(playerId: string, now: Date, weakness?: WeaknessFilter): Promise<PuzzleRow | null>;
  puzzle(playerId: string, mistakeId: string): Promise<PuzzleRow | null>;
  recordAttempt(playerId: string, mistakeId: string, update: PuzzleUpdate): Promise<void>;
  /** Oldest first. */
  attemptsSince(playerId: string, since: Date): Promise<SessionAttemptRow[]>;
  puzzlesWaiting(
    playerId: string,
    now: Date,
    weakness?: WeaknessFilter,
  ): Promise<{ review: number; unseen: number }>;
  /** Costliest first. */
  weaknessPositions(playerId: string, weakness: WeaknessFilter): Promise<WeaknessPositionRow[]>;
  summary(gameId: string, lang: string): Promise<SummaryRow | null>;
  /** Lessons are stored one per line. */
  saveSummary(
    playerId: string,
    gameId: string,
    lang: string,
    lessons: string[],
  ): Promise<SummaryRow>;
  summariesSince(playerId: string, since: Date): Promise<number>;
  /** The coach's stored comments on the game's moves, in this language. */
  comments(gameId: string, lang: string, style: string): Promise<CommentRow[]>;
  saveComment(
    playerId: string,
    gameId: string,
    ply: number,
    voice: { lang: string; style: string },
    text: string,
  ): Promise<void>;
  /** The id of the player's game the play session `sessionId` stored. */
  appGame(playerId: string, sessionId: string): Promise<string | null>;
  three(gameId: string, lang: string): Promise<ThreeRow | null>;
  /** A facts entry marks a model call that gave nothing usable: it counts toward the limit. */
  saveThree(
    gameId: string,
    lang: string,
    texts: string[],
    source?: 'llm' | 'facts',
  ): Promise<ThreeRow>;
  threesSince(playerId: string, since: Date): Promise<number>;
  saveReasons(gameId: string, reasons: readonly MoveReasonRow[]): Promise<void>;
  reasons(gameId: string): Promise<MoveReasonRow[]>;
}

const listColumns = {
  id: games.id,
  source: games.source,
  white: games.white,
  black: games.black,
  whiteRating: games.whiteRating,
  blackRating: games.blackRating,
  result: games.result,
  myColor: games.myColor,
  timeControl: games.timeControl,
  timeClass: games.timeClass,
  playedAt: games.playedAt,
  openingEco: games.openingEco,
  openingName: games.openingName,
  analysisStatus: games.analysisStatus,
  whiteAccuracy: games.whiteAccuracy,
  blackAccuracy: games.blackAccuracy,
  firstOnline: games.firstOnline,
};

const mistakeColumns = {
  id: mistakes.id,
  gameId: mistakes.gameId,
  ply: mistakes.ply,
  fen: mistakes.fen,
  played: mistakes.played,
  best: mistakes.best,
  bestLine: mistakes.bestLine,
  classification: mistakes.classification,
  drop: mistakes.drop,
  phase: mistakes.phase,
  timeTrouble: mistakes.timeTrouble,
  missedMotifs: mistakes.missedMotifs,
  allowedMotifs: mistakes.allowedMotifs,
  familyId: mistakeContexts.familyId,
  status: mistakeContexts.status,
  timesSeen: mistakeContexts.timesSeen,
  timesFixed: mistakeContexts.timesFixed,
};

const puzzleColumns = {
  ...mistakeColumns,
  puzzle: mistakes.puzzle,
  card: mistakeContexts.card,
  explanation: analyses.explanation,
  playedAt: games.playedAt,
  white: games.white,
  black: games.black,
};

const playedMove = and(eq(analyses.gameId, mistakes.gameId), eq(analyses.ply, mistakes.ply));

const notSkipped = sql`coalesce((${mistakes.puzzle}->>'skip')::boolean, false) = false`;

/** Matches the mistakes a profile weakness was counted from; needs `games` joined. */
export function weaknessWhere({ kind, key }: WeaknessFilter): SQL {
  switch (kind) {
    case 'idea':
    case 'endgame':
      return sql`(${key} = any(${mistakes.missedMotifs}) or ${key} = any(${mistakes.allowedMotifs}))`;
    case 'family':
      return eq(mistakeContexts.familyId, key);
    case 'opening':
      return sql`(${mistakes.phase} = 'opening' and ${games.myColor} || '|' || coalesce(${games.openingName}, ${games.openingEco}, '?') = ${key})`;
    case 'time-trouble':
      return eq(mistakes.timeTrouble, true);
    default:
      return sql`false`;
  }
}

// Postgres takes at most 65535 parameters in one statement, and a game binds a few dozen.
const INSERT_BATCH = 500;

export async function insertGames(db: Db, rows: NewGame[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < rows.length; i += INSERT_BATCH) {
    const inserted = await db
      .insert(games)
      .values(rows.slice(i, i + INSERT_BATCH))
      .onConflictDoNothing()
      .returning({ id: games.id });
    added += inserted.length;
  }
  return added;
}

export interface OpeningRow {
  id: string;
  playerId: string;
  pgn: string;
  openingEco: string | null;
  openingName: string | null;
}

/** Imported games whose opening name came from chess.com's URL slug or was missing. */
export function gamesToName(db: Db): Promise<OpeningRow[]> {
  return db
    .select({
      id: games.id,
      playerId: games.playerId,
      pgn: games.pgn,
      openingEco: games.openingEco,
      openingName: games.openingName,
    })
    .from(games)
    .where(
      or(
        eq(games.source, 'chesscom'),
        and(isNull(games.openingName), sql`${games.source} <> 'app'`),
      ),
    );
}

export async function setOpening(db: Db, id: string, eco: string | null, name: string | null) {
  await db.update(games).set({ openingEco: eco, openingName: name }).where(eq(games.id, id));
}

export function gameRepo(db: Db): GameRepo {
  const puzzles = () =>
    db
      .select(puzzleColumns)
      .from(mistakes)
      .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
      .innerJoin(games, eq(games.id, mistakes.gameId))
      .leftJoin(analyses, playedMove);

  return {
    async list(playerId, { limit, before, source }) {
      const mistakeCount = db
        .select({ gameId: mistakes.gameId, n: count().as('n') })
        .from(mistakes)
        .where(eq(mistakes.playerId, playerId))
        .groupBy(mistakes.gameId)
        .as('mistake_count');
      return db
        .select({ ...listColumns, mistakeCount: sql<number>`coalesce(${mistakeCount.n}, 0)::int` })
        .from(games)
        .leftJoin(mistakeCount, eq(mistakeCount.gameId, games.id))
        .where(
          and(
            eq(games.playerId, playerId),
            before ? lt(games.playedAt, before) : undefined,
            source ? eq(games.source, source) : undefined,
          ),
        )
        .orderBy(desc(games.playedAt))
        .limit(limit);
    },
    async detail(gameId) {
      const [game] = await db
        .select({ ...listColumns, playerId: games.playerId, pgn: games.pgn })
        .from(games)
        .where(eq(games.id, gameId));
      if (!game) return null;
      const moves = await db
        .select()
        .from(analyses)
        .where(eq(analyses.gameId, gameId))
        .orderBy(asc(analyses.ply));
      const gameMistakes = await db
        .select(mistakeColumns)
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .where(eq(mistakes.gameId, gameId))
        .orderBy(asc(mistakes.ply));
      return { ...game, analyses: moves, mistakes: gameMistakes };
    },
    insertGames: (rows) => insertGames(db, rows),
    replaceGame: (row) =>
      db.transaction(async (tx) => {
        await tx
          .delete(games)
          .where(
            and(
              eq(games.playerId, row.playerId),
              eq(games.source, row.source),
              eq(games.externalId, row.externalId),
              ne(games.pgn, row.pgn),
            ),
          );
        const inserted = await tx
          .insert(games)
          .values(row)
          .onConflictDoNothing()
          .returning({ id: games.id });
        return inserted.length > 0;
      }),
    async retryFailed(playerId, gameId) {
      const rows = await db
        .update(games)
        .set({ analysisStatus: 'pending' })
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.analysisStatus, 'failed'),
            gameId ? eq(games.id, gameId) : undefined,
          ),
        )
        .returning({ id: games.id });
      return rows.length;
    },
    async profile(playerId) {
      const [row] = await db
        .select({ data: playerProfiles.data })
        .from(playerProfiles)
        .where(eq(playerProfiles.playerId, playerId));
      return row?.data ?? null;
    },
    async playerRating(playerId, timeClass) {
      const rating = sql<
        number | null
      >`case when ${games.myColor} = 'white' then ${games.whiteRating} else ${games.blackRating} end`;
      const [row] = await db
        .select({ rating, source: games.source, timeClass: games.timeClass })
        .from(games)
        .where(
          and(
            eq(games.playerId, playerId),
            or(eq(games.source, 'chesscom'), eq(games.source, 'lichess')),
            // A correspondence rating says little about how someone plays with a clock.
            or(isNull(games.timeClass), ne(games.timeClass, 'daily')),
            sql`${rating} is not null`,
          ),
        )
        .orderBy(
          desc(sql`coalesce(${games.timeClass} = ${timeClass}, false)`),
          desc(games.playedAt),
        )
        .limit(1);
      return row && row.rating !== null && (row.source === 'chesscom' || row.source === 'lichess')
        ? { rating: row.rating, source: row.source, timeClass: row.timeClass }
        : null;
    },
    async nextPuzzle(playerId, now, weakness) {
      const [row] = await puzzles()
        .where(
          and(
            eq(mistakes.playerId, playerId),
            or(isNull(mistakeContexts.nextDueAt), lte(mistakeContexts.nextDueAt, now)),
            notSkipped,
            weakness ? weaknessWhere(weakness) : undefined,
          ),
        )
        .orderBy(sql`${mistakeContexts.nextDueAt} asc nulls last`, desc(mistakes.drop))
        .limit(1);
      return row ?? null;
    },
    async puzzle(playerId, mistakeId) {
      const [row] = await puzzles().where(
        and(eq(mistakes.playerId, playerId), eq(mistakes.id, mistakeId)),
      );
      return row ?? null;
    },
    async recordAttempt(playerId, mistakeId, update) {
      await db.transaction(async (tx) => {
        await tx.insert(puzzleAttempts).values({
          playerId,
          source: 'mistake',
          puzzleId: mistakeId,
          success: update.success,
          timeMs: update.timeMs,
          hints: update.hints,
        });
        await tx
          .update(mistakeContexts)
          .set({
            status: update.status,
            timesFixed: update.timesFixed,
            card: update.card,
            nextDueAt: update.nextDueAt,
          })
          .where(eq(mistakeContexts.mistakeId, mistakeId));
      });
    },
    attemptsSince: (playerId, since) =>
      db
        .select({
          puzzleId: mistakes.id,
          gameId: mistakes.gameId,
          ply: mistakes.ply,
          fen: mistakes.fen,
          white: games.white,
          black: games.black,
          playedAt: games.playedAt,
          missedMotifs: mistakes.missedMotifs,
          success: puzzleAttempts.success,
          hints: puzzleAttempts.hints,
          timeMs: puzzleAttempts.timeMs,
          at: puzzleAttempts.at,
          status: mistakeContexts.status,
          nextDueAt: mistakeContexts.nextDueAt,
        })
        .from(puzzleAttempts)
        .innerJoin(mistakes, sql`${mistakes.id}::text = ${puzzleAttempts.puzzleId}`)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .innerJoin(games, eq(games.id, mistakes.gameId))
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            eq(puzzleAttempts.source, 'mistake'),
            gte(puzzleAttempts.at, since),
          ),
        )
        .orderBy(asc(puzzleAttempts.at)),
    async puzzlesWaiting(playerId, now, weakness) {
      const [row] = await db
        .select({
          review:
            sql<number>`count(*) filter (where ${mistakeContexts.nextDueAt} <= ${now.toISOString()}::timestamptz)`.mapWith(
              Number,
            ),
          unseen: sql<number>`count(*) filter (where ${mistakeContexts.nextDueAt} is null)`.mapWith(
            Number,
          ),
        })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .innerJoin(games, eq(games.id, mistakes.gameId))
        .where(
          and(
            eq(mistakes.playerId, playerId),
            notSkipped,
            weakness ? weaknessWhere(weakness) : undefined,
          ),
        );
      return { review: row?.review ?? 0, unseen: row?.unseen ?? 0 };
    },
    weaknessPositions: (playerId, weakness) =>
      db
        .select({ ...puzzleColumns, myColor: games.myColor, nextDueAt: mistakeContexts.nextDueAt })
        .from(mistakes)
        .innerJoin(mistakeContexts, eq(mistakeContexts.mistakeId, mistakes.id))
        .innerJoin(games, eq(games.id, mistakes.gameId))
        .leftJoin(analyses, playedMove)
        .where(and(eq(mistakes.playerId, playerId), weaknessWhere(weakness)))
        .orderBy(desc(mistakes.drop), desc(games.playedAt)),
    async summary(gameId, lang) {
      const [row] = await db
        .select({ text: coachMessages.text, createdAt: coachMessages.createdAt })
        .from(coachMessages)
        .where(
          and(
            eq(coachMessages.gameId, gameId),
            eq(coachMessages.role, 'summary'),
            eq(coachMessages.lang, lang),
          ),
        )
        .orderBy(desc(coachMessages.createdAt))
        .limit(1);
      return row ? { lessons: row.text.split('\n'), createdAt: row.createdAt } : null;
    },
    async saveSummary(playerId, gameId, lang, lessons) {
      const [row] = await db
        .insert(coachMessages)
        .values({ playerId, gameId, role: 'summary', lang, text: lessons.join('\n') })
        .returning({ createdAt: coachMessages.createdAt });
      return { lessons, createdAt: row!.createdAt };
    },
    async summariesSince(playerId, since) {
      const [row] = await db
        .select({ n: count() })
        .from(coachMessages)
        .where(
          and(
            eq(coachMessages.playerId, playerId),
            eq(coachMessages.role, 'summary'),
            gte(coachMessages.createdAt, since),
          ),
        );
      return row?.n ?? 0;
    },
    comments: (gameId, lang, style) =>
      db
        .select({ ply: sql<number>`${coachMessages.ply}`, text: coachMessages.text })
        .from(coachMessages)
        .where(
          and(
            eq(coachMessages.gameId, gameId),
            eq(coachMessages.role, 'comment'),
            eq(coachMessages.lang, lang),
            eq(coachMessages.style, style),
            isNotNull(coachMessages.ply),
          ),
        )
        .orderBy(asc(coachMessages.ply)),
    async saveComment(playerId, gameId, ply, { lang, style }, text) {
      // Two views of the same game can write the same comment; the first one stays.
      await db
        .insert(coachMessages)
        .values({ playerId, gameId, ply, role: 'comment', lang, style, text })
        .onConflictDoNothing();
    },
    async appGame(playerId, sessionId) {
      const [row] = await db
        .select({ id: games.id })
        .from(games)
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.source, 'app'),
            eq(games.externalId, sessionId),
          ),
        );
      return row?.id ?? null;
    },
    async three(gameId, lang) {
      const [row] = await db
        .select({ three: games.threeThings })
        .from(games)
        .where(eq(games.id, gameId));
      const stored = row?.three?.[lang];
      return stored
        ? {
            lessons: stored.texts,
            createdAt: new Date(stored.at),
            source: stored.source ?? 'llm',
          }
        : null;
    },
    async saveThree(gameId, lang, texts, source = 'llm') {
      const createdAt = new Date();
      const entry = {
        [lang]: { texts, at: createdAt.toISOString(), ...(source === 'facts' && { source }) },
      };
      await db
        .update(games)
        .set({
          threeThings: sql`coalesce(${games.threeThings}, '{}'::jsonb) || ${JSON.stringify(entry)}::jsonb`,
        })
        .where(eq(games.id, gameId));
      return { lessons: texts, createdAt, source };
    },
    async threesSince(playerId, since) {
      const [row] = await db.execute<{ n: number }>(sql`
        select count(*)::int as n
        from ${games}, jsonb_each(${games.threeThings}) as e
        where ${games.playerId} = ${playerId}
          and (e.value ->> 'at')::timestamptz >= ${since.toISOString()}::timestamptz`);
      return row?.n ?? 0;
    },
    async saveReasons(gameId, reasons) {
      if (reasons.length === 0) return;
      await db
        .insert(moveReasons)
        .values(reasons.map((r) => ({ gameId, ...r })))
        .onConflictDoNothing();
    },
    reasons(gameId) {
      return db
        .select({
          ply: moveReasons.ply,
          text: moveReasons.text,
          comment: moveReasons.comment,
          verdict: moveReasons.verdict,
        })
        .from(moveReasons)
        .where(eq(moveReasons.gameId, gameId))
        .orderBy(asc(moveReasons.ply));
    },
  };
}
