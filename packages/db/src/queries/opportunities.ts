import { and, desc, eq, gt, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { opportunities } from '../schema/games.js';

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
  /** Null reopens a chance whose answer was taken back. */
  answered(sessionId: string, ply: number, taken: boolean | null): Promise<void>;
  /** Drops the chances of moves taken back. */
  truncate(sessionId: string, plies: number): Promise<void>;
  /** The player's answered chances, newest first. */
  history(playerId: string, limit: number): Promise<{ theme: string; taken: boolean }[]>;
  /** Answered and taken chances per theme, in all and since `since`. */
  conversion(playerId: string, since: Date): Promise<ThemeConversion[]>;
}

export interface ThemeConversion {
  theme: string;
  answered: number;
  taken: number;
  recentAnswered: number;
  recentTaken: number;
}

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
            createdAt: sql`now()`,
          },
        });
    },
    answered: async (sessionId, ply, taken) => {
      await db
        .update(opportunities)
        .set({ taken })
        .where(and(eq(opportunities.sessionId, sessionId), eq(opportunities.ply, ply)));
    },
    truncate: async (sessionId, plies) => {
      await db
        .delete(opportunities)
        .where(and(eq(opportunities.sessionId, sessionId), gt(opportunities.ply, plies)));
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
