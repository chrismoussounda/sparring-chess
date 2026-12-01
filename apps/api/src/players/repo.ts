import { createHash, randomBytes } from 'node:crypto';
import type { PlayerRepo, PlayerRow, PlayerSummary } from '@sparring/db';
import type { PlayerView } from '@sparring/shared';

export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function toView(row: PlayerRow, summary: PlayerSummary, canEdit: boolean): PlayerView {
  return {
    username: row.chesscomUsername,
    lichessUsername: row.lichessUsername,
    createdAt: row.createdAt.toISOString(),
    lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
    canEdit,
    ...summary,
  };
}

export function memoryPlayerRepo(): PlayerRepo & { rows: PlayerRow[] } {
  const rows: PlayerRow[] = [];
  const tokens = new Map<string, string>();
  return {
    rows,
    async findByUsername(username) {
      return rows.find((r) => r.chesscomUsername === username) ?? null;
    },
    async findById(playerId) {
      return rows.find((r) => r.id === playerId) ?? null;
    },
    async create(username) {
      const row: PlayerRow = {
        id: `p${rows.length + 1}`,
        chesscomUsername: username,
        lichessUsername: null,
        createdAt: new Date(0),
        lastSyncAt: null,
      };
      rows.push(row);
      return row;
    },
    async setLichess(playerId, username) {
      const row = rows.find((r) => r.id === playerId);
      if (row) row.lichessUsername = username;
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
    async summary() {
      return { imports: [], games: { total: 0, analysed: 0, pending: 0, failed: 0 } };
    },
  };
}
