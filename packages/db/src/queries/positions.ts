import { and, asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { gamePositions, games } from '../schema/games.js';

export interface UnindexedGame {
  id: string;
  playerId: string;
  pgn: string;
}

export interface IndexedPosition {
  ply: number;
  position: string;
  uci: string;
  san: string;
}

export interface PlayerMoveRow {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  lastPlayedAt: Date;
}

export interface PositionIndex {
  unindexedGames(limit: number): Promise<UnindexedGame[]>;
  savePositions(game: UnindexedGame, positions: IndexedPosition[]): Promise<void>;
  playerMoves(
    playerId: string,
    position: string,
    color?: 'white' | 'black',
  ): Promise<PlayerMoveRow[]>;
}

const resultCount = (result: string) =>
  sql<number>`count(*) filter (where ${games.result} = ${result})::int`;

export function positionIndex(db: Db): PositionIndex {
  return {
    unindexedGames: (limit) =>
      db
        .select({ id: games.id, playerId: games.playerId, pgn: games.pgn })
        .from(games)
        .where(eq(games.positionsIndexed, false))
        .orderBy(asc(games.createdAt))
        .limit(limit),

    async savePositions(game, positions) {
      await db.transaction(async (tx) => {
        if (positions.length > 0) {
          await tx
            .insert(gamePositions)
            .values(
              positions.map((p) => ({
                gameId: game.id,
                playerId: game.playerId,
                ply: p.ply,
                position: p.position,
                moveUci: p.uci,
                moveSan: p.san,
              })),
            )
            .onConflictDoNothing();
        }
        await tx.update(games).set({ positionsIndexed: true }).where(eq(games.id, game.id));
      });
    },

    playerMoves: (playerId, position, color) =>
      db
        .select({
          uci: gamePositions.moveUci,
          san: sql<string>`min(${gamePositions.moveSan})`,
          white: resultCount('1-0'),
          draws: resultCount('1/2-1/2'),
          black: resultCount('0-1'),
          lastPlayedAt: sql<Date>`max(${games.playedAt})`.mapWith(games.playedAt),
        })
        .from(gamePositions)
        .innerJoin(games, eq(games.id, gamePositions.gameId))
        .where(
          and(
            eq(gamePositions.playerId, playerId),
            eq(gamePositions.position, position),
            color && eq(games.myColor, color),
          ),
        )
        .groupBy(gamePositions.moveUci)
        .orderBy(sql`count(*) desc`, asc(gamePositions.moveUci)),
  };
}
