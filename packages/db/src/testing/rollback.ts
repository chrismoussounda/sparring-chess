import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDb, type Db } from '../client.js';

export const testDatabaseUrl = process.env.DATABASE_URL;

class Rollback extends Error {}

/**
 * Runs a test against the real database inside a transaction that is always rolled back. CI runs
 * the tests before its migrate step, so the migrations are applied first.
 */
export async function withRollback(test: (db: Db) => Promise<void>) {
  const { db, close } = createDb(testDatabaseUrl!, { max: 1 });
  try {
    await migrate(db, {
      migrationsFolder: fileURLToPath(new URL('../../migrations', import.meta.url)),
    });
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
