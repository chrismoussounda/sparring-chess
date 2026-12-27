import { createHash, randomBytes } from 'node:crypto';
import type { PlayerRepo, PlayerRow, PlayerSummary } from '@sparring/db';
import { analysisPace, type PlayerView } from '@sparring/shared';

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function toView(row: PlayerRow, summary: PlayerSummary, canEdit: boolean): PlayerView {
  return {
    handle: row.handle,
    displayName: row.displayName,
    origin: row.origin,
    level: row.level,
    chesscomUsername: row.chesscomUsername,
    lichessUsername: row.lichessUsername,
    createdAt: row.createdAt.toISOString(),
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    coachSupport: row.coachSupport,
    levelUp: canEdit && row.levelUp,
    canEdit,
    imports: summary.imports,
    games: {
      total: summary.games.total,
      analysed: summary.games.analysed,
      pending: summary.games.pending,
      failed: summary.games.failed,
      secondsPerGame: summary.games.pending
        ? analysisPace(
            summary.games.finishedAt.map((at) => at.getTime()),
            Date.now(),
          )
        : null,
    },
  };
}

export function memoryPlayerRepo(): PlayerRepo & {
  rows: PlayerRow[];
  merged: string[][];
  dropTokens(playerId: string, keep: string | null): void;
} {
  const rows: PlayerRow[] = [];
  const merged: string[][] = [];
  const tokens = new Map<string, string>();
  const add = (
    fields: Pick<PlayerRow, 'handle' | 'displayName' | 'origin' | 'level' | 'chesscomUsername'>,
  ) => {
    const row: PlayerRow = {
      id: `p${rows.length + 1}`,
      ...fields,
      lichessUsername: null,
      createdAt: new Date(0),
      lastSyncAt: null,
      coachSupport: fields.level === 'new' ? 3 : 0,
      coachSupportAt: null,
      levelUp: false,
    };
    rows.push(row);
    return row;
  };
  return {
    rows,
    merged,
    async findByHandle(handle) {
      return rows.find((r) => r.handle === handle) ?? null;
    },
    async findByChesscom(username) {
      return rows.find((r) => r.chesscomUsername === username) ?? null;
    },
    async findByLichess(username, except) {
      return rows.find((r) => r.lichessUsername === username && r.id !== except) ?? null;
    },
    async findById(playerId) {
      return rows.find((r) => r.id === playerId) ?? null;
    },
    async createChesscom(username) {
      return add({
        handle: username,
        displayName: username,
        origin: 'chesscom',
        level: 'standard',
        chesscomUsername: username,
      });
    },
    async createSparring(name, handle) {
      if (rows.some((r) => r.handle === handle)) return null;
      return add({
        handle,
        displayName: name,
        origin: 'sparring',
        level: 'new',
        chesscomUsername: null,
      });
    },
    async setLichess(playerId, username) {
      const row = rows.find((r) => r.id === playerId);
      if (row) row.lichessUsername = username;
    },
    async setChesscom(playerId, username) {
      const row = rows.find((r) => r.id === playerId);
      if (row) row.chesscomUsername = username;
    },
    async unlink(playerId, source) {
      const row = rows.find((r) => r.id === playerId)!;
      if (source === 'chesscom') row.chesscomUsername = null;
      else row.lichessUsername = null;
    },
    async merge(from, into) {
      const gone = rows.splice(
        rows.findIndex((r) => r.id === from),
        1,
      )[0]!;
      const row = rows.find((r) => r.id === into)!;
      row.chesscomUsername ??= gone.chesscomUsername;
      row.lichessUsername ??= gone.lichessUsername;
      for (const [hash, owner] of tokens) if (owner === from) tokens.set(hash, into);
      merged.push([from, into]);
    },
    async setLevel(playerId, level) {
      const row = rows.find((r) => r.id === playerId);
      if (row) {
        row.level = level;
        row.levelUp = false;
      }
    },
    async setCoachSupport(playerId, support) {
      const row = rows.find((r) => r.id === playerId);
      if (row) {
        row.coachSupport = support;
        row.coachSupportAt = new Date();
      }
    },
    async setLevelUp(playerId, levelUp) {
      const row = rows.find((r) => r.id === playerId);
      if (row) row.levelUp = levelUp;
    },
    async remove(playerId) {
      rows.splice(
        rows.findIndex((r) => r.id === playerId),
        1,
      );
    },
    async addToken(playerId, tokenHash) {
      tokens.set(tokenHash, playerId);
    },
    async tokenOwner(tokenHash) {
      return tokens.get(tokenHash) ?? null;
    },
    dropTokens(playerId, keep) {
      for (const [hash, owner] of tokens)
        if (owner === playerId && hash !== keep) tokens.delete(hash);
    },
    async summary() {
      return {
        imports: [],
        games: { total: 0, analysed: 0, pending: 0, failed: 0, finishedAt: [] },
      };
    },
  };
}
