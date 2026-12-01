import { and, count, eq, gt, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, imports, type NewGame } from '../schema/games.js';
import { deviceTokens, players } from '../schema/players.js';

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
  player(id: string): Promise<{ chesscomUsername: string; lichessUsername: string | null } | null>;
  importState(playerId: string, source: ImportSource, username: string): Promise<ImportState>;
  saveImport(
    playerId: string,
    source: ImportSource,
    patch: Partial<ImportState> & { status?: 'idle' | 'running' | 'failed'; error?: string | null },
  ): Promise<void>;
  /** Returns how many were new. */
  insertGames(rows: NewGame[]): Promise<number>;
  countGames(playerId: string, source: ImportSource): Promise<number>;
  markSynced(playerId: string): Promise<void>;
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
    async insertGames(rows) {
      if (rows.length === 0) return 0;
      const inserted = await db
        .insert(games)
        .values(rows)
        .onConflictDoNothing()
        .returning({ id: games.id });
      return inserted.length;
    },
    async countGames(playerId, source) {
      const [row] = await db
        .select({ n: count() })
        .from(games)
        .where(and(eq(games.playerId, playerId), eq(games.source, source)));
      return row?.n ?? 0;
    },
    async markSynced(playerId) {
      await db
        .update(players)
        .set({ lastSyncAt: sql`now()` })
        .where(eq(players.id, playerId));
    },
    async activePlayers(days) {
      const rows = await db
        .selectDistinct({ id: deviceTokens.playerId })
        .from(deviceTokens)
        .where(gt(deviceTokens.lastSeenAt, sql`now() - make_interval(days => ${days})`));
      return rows.map((r) => r.id);
    },
  };
}
