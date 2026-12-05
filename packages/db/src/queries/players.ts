import { and, count, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, imports } from '../schema/games.js';
import { deviceTokens, players } from '../schema/players.js';

export interface PlayerRow {
  id: string;
  chesscomUsername: string;
  lichessUsername: string | null;
  createdAt: Date;
  lastSyncAt: Date | null;
}

export interface PlayerSummary {
  imports: {
    source: 'chesscom' | 'lichess';
    username: string;
    status: 'idle' | 'running' | 'failed';
    error: string | null;
    lastSyncAt: string | null;
  }[];
  games: { total: number; analysed: number; pending: number; failed: number };
}

export interface PlayerRepo {
  findByUsername(username: string): Promise<PlayerRow | null>;
  findById(playerId: string): Promise<PlayerRow | null>;
  create(username: string): Promise<PlayerRow>;
  setLichess(playerId: string, username: string | null): Promise<void>;
  remove(playerId: string): Promise<void>;
  addToken(playerId: string, tokenHash: string): Promise<void>;
  /** Owner of the token, and marks it as seen; null once an account owns the player. */
  tokenOwner(tokenHash: string): Promise<string | null>;
  summary(playerId: string): Promise<PlayerSummary>;
}

export function playerRepo(db: Db): PlayerRepo {
  const columns = {
    id: players.id,
    chesscomUsername: players.chesscomUsername,
    lichessUsername: players.lichessUsername,
    createdAt: players.createdAt,
    lastSyncAt: players.lastSyncAt,
  };
  return {
    async findByUsername(username) {
      const [row] = await db
        .select(columns)
        .from(players)
        .where(eq(players.chesscomUsername, username));
      return row ?? null;
    },
    async findById(playerId) {
      const [row] = await db.select(columns).from(players).where(eq(players.id, playerId));
      return row ?? null;
    },
    async create(username) {
      const [created] = await db
        .insert(players)
        .values({ chesscomUsername: username })
        .onConflictDoNothing()
        .returning(columns);
      return created ?? (await this.findByUsername(username))!;
    },
    async setLichess(playerId, username) {
      await db.update(players).set({ lichessUsername: username }).where(eq(players.id, playerId));
    },
    async remove(playerId) {
      await db.delete(players).where(eq(players.id, playerId));
    },
    async addToken(playerId, tokenHash) {
      await db.insert(deviceTokens).values({ playerId, tokenHash });
    },
    async tokenOwner(tokenHash) {
      const [row] = await db
        .update(deviceTokens)
        .set({ lastSeenAt: sql`now()` })
        .from(players)
        .where(
          and(
            eq(deviceTokens.tokenHash, tokenHash),
            eq(players.id, deviceTokens.playerId),
            isNull(players.accountId),
          ),
        )
        .returning({ playerId: deviceTokens.playerId });
      return row?.playerId ?? null;
    },
    async summary(playerId) {
      const importRows = await db.select().from(imports).where(eq(imports.playerId, playerId));
      const statusRows = await db
        .select({ status: games.analysisStatus, n: count() })
        .from(games)
        .where(eq(games.playerId, playerId))
        .groupBy(games.analysisStatus);
      const by = Object.fromEntries(statusRows.map((r) => [r.status, r.n]));
      return {
        imports: importRows.map((r) => ({
          source: r.source,
          username: r.username,
          status: r.status,
          error: r.error,
          lastSyncAt: r.lastSyncAt?.toISOString() ?? null,
        })),
        games: {
          total: statusRows.reduce((sum, r) => sum + r.n, 0),
          analysed: by.done ?? 0,
          pending: (by.pending ?? 0) + (by.running ?? 0),
          failed: by.failed ?? 0,
        },
      };
    },
  };
}
