import { and, eq, gt, sql } from 'drizzle-orm';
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
  };
}
