import { and, asc, count, desc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { games, imports } from '../schema/games.js';
import { deviceTokens, players } from '../schema/players.js';
import { mergePlayers } from './merge.js';
import { gamesOf } from './sync.js';

export interface PlayerRow {
  id: string;
  handle: string;
  displayName: string;
  origin: 'chesscom' | 'sparring';
  level: 'new' | 'standard';
  coachSupport: number;
  coachSupportAt: Date | null;
  levelUp: boolean;
  chesscomUsername: string | null;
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
    ratings: Partial<Record<string, number>> | null;
    games: number;
    more: boolean;
  }[];
  games: {
    total: number;
    analysed: number;
    pending: number;
    failed: number;
    /** When the latest analysed games finished, newest first. */
    finishedAt: Date[];
  };
}

export interface PlayerRepo {
  findByHandle(handle: string): Promise<PlayerRow | null>;
  findByChesscom(username: string): Promise<PlayerRow | null>;
  /** Lichess usernames are not unique: the oldest other player with it. */
  findByLichess(username: string, except: string): Promise<PlayerRow | null>;
  findById(playerId: string): Promise<PlayerRow | null>;
  createChesscom(username: string): Promise<PlayerRow>;
  createSparring(name: string, handle: string): Promise<PlayerRow | null>;
  setLichess(playerId: string, username: string | null): Promise<void>;
  setChesscom(playerId: string, username: string): Promise<void>;
  /** Forgets the site's username and import progress; the games imported from it stay. */
  unlink(playerId: string, source: 'chesscom' | 'lichess'): Promise<void>;
  merge(from: string, into: string): Promise<void>;
  setLevel(playerId: string, level: PlayerRow['level']): Promise<void>;
  setCoachSupport(playerId: string, support: number): Promise<void>;
  setLevelUp(playerId: string, levelUp: boolean): Promise<void>;
  remove(playerId: string): Promise<void>;
  addToken(playerId: string, tokenHash: string): Promise<void>;
  /** Owner of the token, and marks it as seen; null once an account owns the player. */
  tokenOwner(tokenHash: string): Promise<string | null>;
  summary(playerId: string): Promise<PlayerSummary>;
}

export const playerColumns = {
  id: players.id,
  handle: players.handle,
  displayName: players.displayName,
  origin: players.origin,
  level: players.level,
  coachSupport: players.coachSupport,
  coachSupportAt: players.coachSupportAt,
  levelUp: players.levelUp,
  chesscomUsername: players.chesscomUsername,
  lichessUsername: players.lichessUsername,
  createdAt: players.createdAt,
  lastSyncAt: players.lastSyncAt,
};

export function playerRepo(db: Db): PlayerRepo {
  const columns = playerColumns;
  return {
    async findByHandle(handle) {
      const [row] = await db.select(columns).from(players).where(eq(players.handle, handle));
      return row ?? null;
    },
    async findByChesscom(username) {
      const [row] = await db
        .select(columns)
        .from(players)
        .where(eq(players.chesscomUsername, username));
      return row ?? null;
    },
    async findByLichess(username, except) {
      const [row] = await db
        .select(columns)
        .from(players)
        .where(and(eq(players.lichessUsername, username), ne(players.id, except)))
        .orderBy(asc(players.createdAt))
        .limit(1);
      return row ?? null;
    },
    async findById(playerId) {
      const [row] = await db.select(columns).from(players).where(eq(players.id, playerId));
      return row ?? null;
    },
    async createChesscom(username) {
      const [created] = await db
        .insert(players)
        .values({ handle: username, chesscomUsername: username, displayName: username })
        .onConflictDoNothing()
        .returning(columns);
      return created ?? (await this.findByChesscom(username))!;
    },
    async createSparring(name, handle) {
      const [created] = await db
        .insert(players)
        .values({ handle, displayName: name, origin: 'sparring', level: 'new', coachSupport: 3 })
        .onConflictDoNothing()
        .returning(columns);
      return created ?? null;
    },
    async setLichess(playerId, username) {
      await db
        .update(players)
        .set({ lichessUsername: username, lichessLinkedAt: sql`now()` })
        .where(eq(players.id, playerId));
    },
    async setChesscom(playerId, username) {
      await db
        .update(players)
        .set({ chesscomUsername: username, chesscomLinkedAt: sql`now()` })
        .where(eq(players.id, playerId));
    },
    unlink: (playerId, source) =>
      db.transaction(async (tx) => {
        await tx
          .update(players)
          .set({
            ...(source === 'chesscom'
              ? { chesscomUsername: null, chesscomLinkedAt: sql`now()` }
              : { lichessUsername: null, lichessLinkedAt: sql`now()` }),
          })
          .where(eq(players.id, playerId));
        await tx
          .delete(imports)
          .where(and(eq(imports.playerId, playerId), eq(imports.source, source)));
      }),
    merge: (from, into) => mergePlayers(db, from, into),
    async setLevel(playerId, level) {
      await db.update(players).set({ level, levelUp: false }).where(eq(players.id, playerId));
    },
    async setCoachSupport(playerId, support) {
      await db
        .update(players)
        .set({ coachSupport: support, coachSupportAt: sql`now()` })
        .where(eq(players.id, playerId));
    },
    async setLevelUp(playerId, levelUp) {
      await db.update(players).set({ levelUp }).where(eq(players.id, playerId));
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
      const imported = await Promise.all(
        importRows.map((r) => db.$count(games, gamesOf(playerId, r.source, r.username))),
      );
      const finished =
        by.pending || by.running
          ? await db
              .select({ at: games.analysedAt })
              .from(games)
              .where(and(eq(games.playerId, playerId), isNotNull(games.analysedAt)))
              .orderBy(desc(games.analysedAt))
              .limit(11)
          : [];
      return {
        imports: importRows.map((r, i) => ({
          source: r.source,
          username: r.username,
          status: r.status,
          error: r.error,
          lastSyncAt: r.lastSyncAt?.toISOString() ?? null,
          ratings: r.ratings ?? null,
          games: imported[i]!,
          more: r.source === 'lichess' && r.lastGameAt !== null && !r.complete,
        })),
        games: {
          total: statusRows.reduce((sum, r) => sum + r.n, 0),
          analysed: by.done ?? 0,
          pending: (by.pending ?? 0) + (by.running ?? 0),
          failed: by.failed ?? 0,
          finishedAt: finished.flatMap((r) => (r.at ? [r.at] : [])),
        },
      };
    },
  };
}
