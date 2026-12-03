import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb, type Db } from '../client.js';

export const testDatabaseUrl = process.env.DATABASE_URL;

export const migrationLockKey = 7_265_190;

class Rollback extends Error {}

/**
 * Vitest runs test files in parallel, and on CI's empty database two files migrating at once both
 * create the same tables, so the migrations are serialised with an advisory lock. `db` must hold a
 * single connection: the lock belongs to the session that took it.
 */
export async function applyMigrations(db: Db) {
  await db.execute(sql`select pg_advisory_lock(${migrationLockKey})`);
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../../migrations', import.meta.url)),
    });
  } finally {
    await db.execute(sql`select pg_advisory_unlock(${migrationLockKey})`);
  }
}

/**
 * Runs a test against the real database inside a transaction that is always rolled back. CI runs
 * the tests before its migrate step, so the migrations are applied first.
 */
export async function withRollback(test: (db: Db) => Promise<void>) {
  const { db, close } = createDb(testDatabaseUrl!, { max: 1 });
  try {
    await applyMigrations(db);
    await db
      .transaction(async (tx) => {
        await test(tx as unknown as Db);
        throw new Rollback();
      })
      .catch((err: unknown) => {
        if (!(err instanceof Rollback)) throw err;
      });
  } finally {
    await close();
  }
}
