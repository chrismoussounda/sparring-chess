import { and, asc, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { gamePositions, games, pitfallEncounters, pitfalls } from '../schema/games.js';

export interface OpeningPositionRow {
  position: string;
  color: 'white' | 'black';
  /** 1-based ply of the player's move there, in the latest game that reached it. */
  ply: number;
  games: number;
  /** Every move the player chose there. */
  played: string[];
  /** The moves from the start that led there, in that latest game. */
  line: string[];
}

export interface PitfallRow {
  id: string;
  position: string;
  rating: number;
  games: number;
  best: string | null;
  moves: unknown;
  scannedAt: Date;
}

export interface PitfallEncounter {
  playerId: string;
  pitfallId: string;
  sessionId: string;
  ply: number;
  fen: string;
  outcome: 'fixed' | 'repeated';
  played: string;
  helped: boolean;
}

export interface PitfallRepo {
  /** Positions where the player was to move in at least `minGames` games, most reached first. */
  openingPositions(
    playerId: string,
    options: { minGames: number; maxPly: number },
  ): Promise<OpeningPositionRow[]>;
  /** The positions already scanned at this rating. */
  scanned(positions: readonly string[], rating: number): Promise<PitfallRow[]>;
  save(row: Omit<PitfallRow, 'id' | 'scannedAt'>): Promise<void>;
  pitfall(id: string): Promise<PitfallRow | null>;
  /** Newest first. */
  encounters(
    playerId: string,
  ): Promise<{ pitfallId: string; outcome: 'fixed' | 'repeated'; helped: boolean }[]>;
  /** False when this game already counted the pitfall. */
  recordEncounter(encounter: PitfallEncounter): Promise<boolean>;
}

export function pitfallRepo(db: Db): PitfallRepo {
  return {
    openingPositions: async (playerId, { minGames, maxPly }) => {
      // Both picks need the same order, ties included, so the ply belongs to the picked game.
      const newest = sql`order by ${games.playedAt} desc, ${games.id} desc, ${gamePositions.ply} desc`;
      const latest = sql<string>`(array_agg(${games.id} ${newest}))[1]`;
      const rows = await db
        .select({
          position: gamePositions.position,
          color: games.myColor,
          games: sql<number>`count(distinct ${games.id})::int`,
          played: sql<string[]>`array_agg(distinct ${gamePositions.moveUci})`,
          gameId: latest,
          ply: sql<number>`(array_agg(${gamePositions.ply} ${newest}))[1]`,
        })
        .from(gamePositions)
        .innerJoin(games, eq(games.id, gamePositions.gameId))
        .where(
          and(
            eq(gamePositions.playerId, playerId),
            lte(gamePositions.ply, maxPly),
            // The player's own moves: odd plies as White, even ones as Black.
            sql`(${gamePositions.ply} % 2 = 1) = (${games.myColor} = 'white')`,
          ),
        )
        .groupBy(gamePositions.position, games.myColor)
        .having(sql`count(distinct ${games.id}) >= ${minGames}`)
        .orderBy(sql`count(distinct ${games.id}) desc`, asc(gamePositions.position));
      if (rows.length === 0) return [];
      const moves = await db
        .select({
          gameId: gamePositions.gameId,
          ply: gamePositions.ply,
          uci: gamePositions.moveUci,
        })
        .from(gamePositions)
        .where(
          and(
            inArray(gamePositions.gameId, [...new Set(rows.map((r) => r.gameId))]),
            lte(gamePositions.ply, maxPly),
          ),
        )
        .orderBy(asc(gamePositions.ply));
      return rows.map(({ gameId, ...row }) => ({
        ...row,
        line: moves.filter((m) => m.gameId === gameId && m.ply < row.ply).map((m) => m.uci),
      }));
    },
    scanned: (positions, rating) =>
      positions.length === 0
        ? Promise.resolve([])
        : db
            .select()
            .from(pitfalls)
            .where(and(inArray(pitfalls.position, [...positions]), eq(pitfalls.rating, rating))),
    save: async (row) => {
      await db
        .insert(pitfalls)
        .values(row)
        .onConflictDoUpdate({
          target: [pitfalls.position, pitfalls.rating],
          set: { games: row.games, best: row.best, moves: row.moves, scannedAt: new Date() },
        });
    },
    pitfall: async (id) => {
      const [row] = await db.select().from(pitfalls).where(eq(pitfalls.id, id));
      return row ?? null;
    },
    encounters: (playerId) =>
      db
        .select({
          pitfallId: pitfallEncounters.pitfallId,
          outcome: pitfallEncounters.outcome,
          helped: pitfallEncounters.helped,
        })
        .from(pitfallEncounters)
        .where(eq(pitfallEncounters.playerId, playerId))
        .orderBy(desc(pitfallEncounters.at)),
    recordEncounter: async (encounter) => {
      const inserted = await db
        .insert(pitfallEncounters)
        .values(encounter)
        .onConflictDoNothing()
        .returning({ id: pitfallEncounters.id });
      return inserted.length > 0;
    },
  };
}
