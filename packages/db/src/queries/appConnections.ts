import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { appCodes, appConnections } from '../schema/accounts.js';

export interface AppCode {
  accountId: string;
  challenge: string;
  name: string;
}

export interface AppConnection {
  id: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date;
}

export interface AppConnectionRepo {
  addCode(codeHash: string, code: AppCode, expiresAt: Date): Promise<void>;
  /** Uses the code up; null when it is unknown or expired. */
  takeCode(codeHash: string): Promise<AppCode | null>;
  add(accountId: string, tokenHash: string, name: string): Promise<void>;
  /** The connection behind a token, now marked as used. */
  use(tokenHash: string): Promise<{ id: string; accountId: string } | null>;
  list(accountId: string): Promise<AppConnection[]>;
  remove(accountId: string, id: string): Promise<boolean>;
}

export function appConnectionRepo(db: Db): AppConnectionRepo {
  return {
    async addCode(codeHash, code, expiresAt) {
      await db.delete(appCodes).where(lt(appCodes.expiresAt, sql`now()`));
      await db.insert(appCodes).values({ codeHash, ...code, expiresAt });
    },
    async takeCode(codeHash) {
      const [row] = await db.delete(appCodes).where(eq(appCodes.codeHash, codeHash)).returning();
      if (!row || row.expiresAt <= new Date()) return null;
      return { accountId: row.accountId, challenge: row.challenge, name: row.name };
    },
    async add(accountId, tokenHash, name) {
      await db.insert(appConnections).values({ accountId, tokenHash, name });
    },
    async use(tokenHash) {
      const [row] = await db
        .update(appConnections)
        .set({ lastUsedAt: sql`now()` })
        .where(eq(appConnections.tokenHash, tokenHash))
        .returning({ id: appConnections.id, accountId: appConnections.accountId });
      return row ?? null;
    },
    list: (accountId) =>
      db
        .select({
          id: appConnections.id,
          name: appConnections.name,
          createdAt: appConnections.createdAt,
          lastUsedAt: appConnections.lastUsedAt,
        })
        .from(appConnections)
        .where(eq(appConnections.accountId, accountId))
        .orderBy(desc(appConnections.lastUsedAt)),
    async remove(accountId, id) {
      const removed = await db
        .delete(appConnections)
        .where(and(eq(appConnections.id, id), eq(appConnections.accountId, accountId)))
        .returning({ id: appConnections.id });
      return removed.length > 0;
    },
  };
}
