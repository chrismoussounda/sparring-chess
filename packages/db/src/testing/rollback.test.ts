import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb } from '../client.js';
import { applyMigrations, migrationLockKey, testDatabaseUrl } from './rollback.js';

describe.skipIf(!testDatabaseUrl)('applyMigrations', () => {
  it('waits while another test file is migrating', async () => {
    const holder = createDb(testDatabaseUrl!, { max: 1 });
    const waiter = createDb(testDatabaseUrl!, { max: 1 });
    try {
      await holder.db.execute(sql`select pg_advisory_lock(${migrationLockKey})`);
      let done = false;
      const migrating = applyMigrations(waiter.db).then(() => {
        done = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(done).toBe(false);

      await holder.db.execute(sql`select pg_advisory_unlock(${migrationLockKey})`);
      await migrating;
      expect(done).toBe(true);
    } finally {
      await Promise.all([holder.close(), waiter.close()]);
    }
  });
});
