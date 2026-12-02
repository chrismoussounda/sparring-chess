import { and, asc, desc, eq, gt, gte, isNotNull, isNull, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { opportunities, puzzleAttempts } from '../schema/games.js';
import type { PuzzleUpdate } from './games.js';

export interface OfferedOpportunity {
  playerId: string;
  sessionId: string;
  ply: number;
  fen: string;
  offeredMove: string;
  expectedReply: string;
  theme: string;
  gain: number;
  findProbability: number | null;
  naturalness: number | null;
  level: 'beginner' | 'normal';
}

export interface OpportunityRepo {
  /** Saves a chance; a chance offered again at the same ply, after a takeback, replaces it. */
  offered(chance: OfferedOpportunity): Promise<void>;
  /** Null reopens a chance whose answer was taken back; `played` is the move that let it go. */
  answered(
    sessionId: string,
    ply: number,
    taken: boolean | null,
    played?: string | null,
  ): Promise<void>;
  setPuzzle(sessionId: string, ply: number, puzzle: unknown): Promise<void>;
  /** The missed chance to practise next: due ones first, then the newest never tried. */
  nextPuzzle(playerId: string, now: Date): Promise<ChancePuzzleRow | null>;
  puzzle(playerId: string, id: string): Promise<ChancePuzzleRow | null>;
  recordAttempt(playerId: string, id: string, update: PuzzleUpdate): Promise<void>;
  attemptsSince(playerId: string, since: Date): Promise<ChanceAttemptRow[]>;
  waiting(playerId: string, now: Date): Promise<{ review: number; unseen: number }>;
  /** Drops the chances of moves taken back. */
  truncate(sessionId: string, plies: number): Promise<void>;
  /** The player's answered chances, newest first. */
  history(playerId: string, limit: number): Promise<{ theme: string; taken: boolean }[]>;
  /** Answered and taken chances per theme, in all and since `since`. */
  conversion(playerId: string, since: Date): Promise<ThemeConversion[]>;
}

export interface ChancePuzzleRow {
  id: string;
  ply: number;
  fen: string;
  offeredMove: string;
  expectedReply: string;
  theme: string;
  played: string | null;
  puzzle: unknown;
  status: 'new' | 'repeated' | 'improving' | 'fixed';
  timesSeen: number;
  timesFixed: number;
  card: unknown;
  createdAt: Date;
}

export interface ChanceAttemptRow {
  puzzleId: string;
  fen: string;
  theme: string;
  createdAt: Date;
  success: boolean;
  hints: number;
  timeMs: number;
  at: Date;
  status: ChancePuzzleRow['status'];
  nextDueAt: Date | null;
}

export interface ThemeConversion {
  theme: string;
  answered: number;
  taken: number;
  recentAnswered: number;
  recentTaken: number;
}

const puzzleColumns = {
  id: opportunities.id,
  ply: opportunities.ply,
  fen: opportunities.fen,
  offeredMove: opportunities.offeredMove,
  expectedReply: opportunities.expectedReply,
  theme: opportunities.theme,
  played: opportunities.played,
  puzzle: opportunities.puzzle,
  status: opportunities.status,
  timesSeen: opportunities.timesSeen,
  timesFixed: opportunities.timesFixed,
  card: opportunities.card,
  createdAt: opportunities.createdAt,
};

const missedWithPuzzle = (playerId: string) =>
  and(
    eq(opportunities.playerId, playerId),
    eq(opportunities.taken, false),
    isNotNull(opportunities.puzzle),
  );

export function opportunityRepo(db: Db): OpportunityRepo {
  return {
    offered: async (chance) => {
      await db
        .insert(opportunities)
        .values(chance)
        .onConflictDoUpdate({
          target: [opportunities.sessionId, opportunities.ply],
          set: {
            fen: chance.fen,
            offeredMove: chance.offeredMove,
            expectedReply: chance.expectedReply,
            theme: chance.theme,
            gain: chance.gain,
            findProbability: chance.findProbability,
            naturalness: chance.naturalness,
            level: chance.level,
            taken: null,
            played: null,
            puzzle: null,
            status: 'new',
            timesSeen: 0,
            timesFixed: 0,
            nextDueAt: null,
            card: null,
            createdAt: sql`now()`,
          },
        });
    },
    answered: async (sessionId, ply, taken, played = null) => {
      await db
        .update(opportunities)
        .set({ taken, played: taken === false ? played : null, puzzle: null })
        .where(and(eq(opportunities.sessionId, sessionId), eq(opportunities.ply, ply)));
    },
    truncate: async (sessionId, plies) => {
      await db
        .delete(opportunities)
        .where(and(eq(opportunities.sessionId, sessionId), gt(opportunities.ply, plies)));
    },
    setPuzzle: async (sessionId, ply, puzzle) => {
      await db
        .update(opportunities)
        .set({ puzzle })
        .where(
          and(
            eq(opportunities.sessionId, sessionId),
            eq(opportunities.ply, ply),
            eq(opportunities.taken, false),
          ),
        );
    },
    nextPuzzle: async (playerId, now) => {
      const [row] = await db
        .select(puzzleColumns)
        .from(opportunities)
        .where(
          and(
            missedWithPuzzle(playerId),
            or(isNull(opportunities.nextDueAt), lte(opportunities.nextDueAt, now)),
          ),
        )
        .orderBy(sql`${opportunities.nextDueAt} asc nulls last`, desc(opportunities.createdAt))
        .limit(1);
      return row ?? null;
    },
    puzzle: async (playerId, id) => {
      const [row] = await db
        .select(puzzleColumns)
        .from(opportunities)
        .where(and(missedWithPuzzle(playerId), eq(opportunities.id, id)));
      return row ?? null;
    },
    recordAttempt: async (playerId, id, update) => {
      await db.transaction(async (tx) => {
        await tx.insert(puzzleAttempts).values({
          playerId,
          source: 'chance',
          puzzleId: id,
          success: update.success,
          timeMs: update.timeMs,
          hints: update.hints,
        });
        await tx
          .update(opportunities)
          .set({
            status: update.status,
            timesSeen: sql`${opportunities.timesSeen} + 1`,
            timesFixed: update.timesFixed,
            card: update.card,
            nextDueAt: update.nextDueAt,
          })
          .where(eq(opportunities.id, id));
      });
    },
    attemptsSince: (playerId, since) =>
      db
        .select({
          puzzleId: opportunities.id,
          fen: opportunities.fen,
          theme: opportunities.theme,
          createdAt: opportunities.createdAt,
          success: puzzleAttempts.success,
          hints: puzzleAttempts.hints,
          timeMs: puzzleAttempts.timeMs,
          at: puzzleAttempts.at,
          status: opportunities.status,
          nextDueAt: opportunities.nextDueAt,
        })
        .from(puzzleAttempts)
        .innerJoin(opportunities, sql`${opportunities.id}::text = ${puzzleAttempts.puzzleId}`)
        .where(
          and(
            eq(puzzleAttempts.playerId, playerId),
            eq(puzzleAttempts.source, 'chance'),
            gte(puzzleAttempts.at, since),
          ),
        )
        .orderBy(asc(puzzleAttempts.at)),
    waiting: async (playerId, now) => {
      const [row] = await db
        .select({
          review:
            sql<number>`count(*) filter (where ${opportunities.nextDueAt} <= ${now.toISOString()}::timestamptz)`.mapWith(
              Number,
            ),
          unseen: sql<number>`count(*) filter (where ${opportunities.nextDueAt} is null)`.mapWith(
            Number,
          ),
        })
        .from(opportunities)
        .where(missedWithPuzzle(playerId));
      return { review: row?.review ?? 0, unseen: row?.unseen ?? 0 };
    },
    history: async (playerId, limit) => {
      const rows = await db
        .select({ theme: opportunities.theme, taken: opportunities.taken })
        .from(opportunities)
        .where(and(eq(opportunities.playerId, playerId), isNotNull(opportunities.taken)))
        .orderBy(desc(opportunities.createdAt), desc(opportunities.ply))
        .limit(limit);
      return rows.map((r) => ({ theme: r.theme, taken: r.taken === true }));
    },
    conversion: async (playerId, since) => {
      const recent = sql`${opportunities.createdAt} >= ${since.toISOString()}::timestamptz`;
      return db
        .select({
          theme: opportunities.theme,
          answered: sql<number>`count(*)::int`,
          taken: sql<number>`count(*) filter (where ${opportunities.taken})::int`,
          recentAnswered: sql<number>`count(*) filter (where ${recent})::int`,
          recentTaken: sql<number>`count(*) filter (where ${opportunities.taken} and ${recent})::int`,
        })
        .from(opportunities)
        .where(and(eq(opportunities.playerId, playerId), isNotNull(opportunities.taken)))
        .groupBy(opportunities.theme)
        .orderBy(desc(sql`count(*)`), opportunities.theme);
    },
  };
}
