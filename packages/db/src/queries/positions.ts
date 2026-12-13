import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { analyses, gamePositions, games } from '../schema/games.js';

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

export interface GameOpening {
  gameId: string;
  playerId: string;
  color: 'white' | 'black';
  openingName: string | null;
  positions: IndexedPosition[];
}

export interface OpeningPlyRow {
  ply: number;
  position: string;
  uci: string;
  san: string;
  /** Win points the move lost, from the mover's side; null before analysis. */
  drop: number | null;
  best: string | null;
}

export interface OpeningGameRow {
  /** 1, 0.5 or 0 from the player's side. */
  score: number;
  playedAt: Date;
  plies: OpeningPlyRow[];
}

export interface PositionIndex {
  unindexedGames(limit: number): Promise<UnindexedGame[]>;
  gamePlayers(): Promise<string[]>;
  savePositions(game: UnindexedGame, positions: IndexedPosition[]): Promise<void>;
  playerMoves(
    playerId: string,
    position: string,
    color?: 'white' | 'black',
  ): Promise<PlayerMoveRow[]>;
  openings(
    filter: { playerId: string; limit: number } | { gameId: string },
  ): Promise<GameOpening[]>;
  /** The player's games in this colour, latest first, with their first plies and the engine's verdicts. */
  openingGames(
    playerId: string,
    color: 'white' | 'black',
    options: { limit: number; maxPlies: number },
  ): Promise<OpeningGameRow[]>;
}

const resultCount = (result: string) =>
  sql<number>`count(*) filter (where ${games.result} = ${result})::int`;

export function positionIndex(db: Db): PositionIndex {
  return {
    async gamePlayers() {
      const rows = await db.selectDistinct({ playerId: games.playerId }).from(games);
      return rows.map((row) => row.playerId);
    },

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

    async openings(filter) {
      const rows = await db
        .select({
          gameId: games.id,
          playerId: games.playerId,
          color: games.myColor,
          openingName: games.openingName,
        })
        .from(games)
        .where(
          'gameId' in filter
            ? eq(games.id, filter.gameId)
            : and(eq(games.playerId, filter.playerId), eq(games.positionsIndexed, true)),
        )
        .orderBy(desc(games.playedAt))
        .limit('gameId' in filter ? 1 : filter.limit);
      if (rows.length === 0) return [];
      const positions = await db
        .select({
          gameId: gamePositions.gameId,
          ply: gamePositions.ply,
          position: gamePositions.position,
          uci: gamePositions.moveUci,
          san: gamePositions.moveSan,
        })
        .from(gamePositions)
        .where(
          inArray(
            gamePositions.gameId,
            rows.map((row) => row.gameId),
          ),
        )
        .orderBy(asc(gamePositions.gameId), asc(gamePositions.ply));
      const byGame = new Map<string, IndexedPosition[]>();
      for (const { gameId, ...position } of positions) {
        const list = byGame.get(gameId) ?? [];
        list.push(position);
        byGame.set(gameId, list);
      }
      return rows.map((row) => ({ ...row, positions: byGame.get(row.gameId) ?? [] }));
    },

    async openingGames(playerId, color, { limit, maxPlies }) {
      const rows = await db
        .select({ id: games.id, result: games.result, playedAt: games.playedAt })
        .from(games)
        .where(
          and(
            eq(games.playerId, playerId),
            eq(games.myColor, color),
            eq(games.positionsIndexed, true),
          ),
        )
        .orderBy(desc(games.playedAt))
        .limit(limit);
      if (rows.length === 0) return [];
      const plies = await db
        .select({
          gameId: gamePositions.gameId,
          ply: gamePositions.ply,
          position: gamePositions.position,
          uci: gamePositions.moveUci,
          san: gamePositions.moveSan,
          drop: sql<number | null>`greatest(0, ${analyses.winBefore} - ${analyses.winAfter})`,
          best: analyses.bestMove,
        })
        .from(gamePositions)
        .leftJoin(
          analyses,
          and(eq(analyses.gameId, gamePositions.gameId), eq(analyses.ply, gamePositions.ply)),
        )
        .where(
          and(
            inArray(
              gamePositions.gameId,
              rows.map((row) => row.id),
            ),
            sql`${gamePositions.ply} <= ${maxPlies}`,
          ),
        )
        .orderBy(asc(gamePositions.gameId), asc(gamePositions.ply));
      const byGame = new Map<string, OpeningPlyRow[]>();
      for (const { gameId, ...ply } of plies) {
        const list = byGame.get(gameId) ?? [];
        list.push(ply);
        byGame.set(gameId, list);
      }
      const win = color === 'white' ? '1-0' : '0-1';
      return rows.map((row) => ({
        score: row.result === win ? 1 : row.result === '1/2-1/2' ? 0.5 : 0,
        playedAt: row.playedAt,
        plies: byGame.get(row.id) ?? [],
      }));
    },
  };
}
