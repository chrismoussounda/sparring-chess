import { and, asc, count, eq, gt, gte, inArray, max, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, imports, type NewGame } from '../schema/games.js';
import { deviceTokens, players } from '../schema/players.js';
import { insertGames } from './games.js';

export type ImportSource = 'chesscom' | 'lichess';

type GameColumns = Pick<
  NewGame,
  | 'source'
  | 'externalId'
  | 'pgn'
  | 'white'
  | 'black'
  | 'whiteRating'
  | 'blackRating'
  | 'result'
  | 'timeControl'
  | 'timeClass'
  | 'playedAt'
  | 'openingEco'
  | 'openingName'
  | 'myColor'
>;

export function gameRow(playerId: string, game: GameColumns): NewGame {
  return {
    playerId,
    source: game.source,
    externalId: game.externalId,
    pgn: game.pgn,
    white: game.white,
    black: game.black,
    whiteRating: game.whiteRating,
    blackRating: game.blackRating,
    result: game.result,
    timeControl: game.timeControl,
    timeClass: game.timeClass,
    playedAt: game.playedAt,
    openingEco: game.openingEco,
    openingName: game.openingName,
    myColor: game.myColor,
  };
}

export interface ImportState {
  doneArchives: string[];
  etags: Record<string, string>;
  lastGameAt: Date | null;
}

export interface SyncStore {
  player(
    id: string,
  ): Promise<{ chesscomUsername: string | null; lichessUsername: string | null } | null>;
  importState(playerId: string, source: ImportSource, username: string): Promise<ImportState>;
  saveImport(
    playerId: string,
    source: ImportSource,
    patch: Partial<ImportState> & {
      status?: 'idle' | 'running' | 'failed';
      error?: string | null;
      ratings?: Partial<Record<string, number>>;
      ratingsAt?: Date;
    },
  ): Promise<void>;
  /** Returns how many were new. */
  insertGames(rows: NewGame[]): Promise<number>;
  countGames(playerId: string, source: ImportSource): Promise<number>;
  /** When the player's newest game from this source was played; null before the first. */
  newestGameAt(playerId: string, source: ImportSource): Promise<Date | null>;
  markSynced(playerId: string): Promise<void>;
  /** A new player's earliest online games, up to `limit` in all, get the detailed review. */
  markFirstOnline(playerId: string, limit: number): Promise<number>;
  activePlayers(days: number): Promise<string[]>;
}

export function syncStore(db: Db): SyncStore {
  return {
    async player(id) {
      const [row] = await db
        .select({
          chesscomUsername: players.chesscomUsername,
          lichessUsername: players.lichessUsername,
        })
        .from(players)
        .where(eq(players.id, id));
      return row ?? null;
    },
    async importState(playerId, source, username) {
      const [row] = await db
        .insert(imports)
        .values({ playerId, source, username })
        .onConflictDoUpdate({
          target: [imports.playerId, imports.source],
          set: { username },
        })
        .returning();
      return { doneArchives: row!.doneArchives, etags: row!.etags, lastGameAt: row!.lastGameAt };
    },
    async saveImport(playerId, source, patch) {
      await db
        .update(imports)
        .set({ ...patch, ...(patch.status === 'idle' && { lastSyncAt: sql`now()` }) })
        .where(and(eq(imports.playerId, playerId), eq(imports.source, source)));
    },
    insertGames: (rows) => insertGames(db, rows),
    async countGames(playerId, source) {
      const [row] = await db
        .select({ n: count() })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.source, source)));
      return row?.n ?? 0;
    },
    async newestGameAt(playerId, source) {
      const [row] = await db
        .select({ at: max(games.playedAt) })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.source, source)));
      return row?.at ?? null;
    },
    async markSynced(playerId) {
      await db
        .update(players)
        .set({ lastSyncAt: sql`now()` })
        .where(eq(players.id, playerId));
    },
    markFirstOnline: (playerId, limit) =>
      db.transaction(async (tx) => {
        const [player] = await tx
          .select({ level: players.level, joinedAt: players.createdAt })
          .from(players)
          .where(eq(players.id, playerId))
          .for('update');
        if (player?.level !== 'new') return 0;
        const [marked] = await tx
          .select({ n: count() })
          .from(games)
          .where(and(eq(games.playerId, playerId), eq(games.firstOnline, true)));
        const room = limit - (marked?.n ?? 0);
        if (room <= 0) return 0;
        const ids = tx
          .select({ id: games.id })
          .from(games)
          .where(
            and(
              eq(games.playerId, playerId),
              inArray(games.source, ['chesscom', 'lichess']),
              eq(games.firstOnline, false),
              // An account linked with years of games: the review is for what they play now.
              gte(games.playedAt, player.joinedAt),
            ),
          )
          .orderBy(asc(games.playedAt))
          .limit(room);
        const rows = await tx
          .update(games)
          .set({ firstOnline: true })
          .where(inArray(games.id, ids))
          .returning({ id: games.id });
        return rows.length;
      }),
    async activePlayers(days) {
      const rows = await db
        .selectDistinct({ id: deviceTokens.playerId })
        .from(deviceTokens)
        .where(gt(deviceTokens.lastSeenAt, sql`now() - make_interval(days => ${days})`));
      return rows.map((r) => r.id);
    },
  };
}
