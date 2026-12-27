import { describe, expect, it } from 'vitest';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { accountRepo } from './accounts.js';
import { appConnectionRepo } from './appConnections.js';

const later = () => new Date(Date.now() + 60_000);

describe.skipIf(!testDatabaseUrl)('appConnectionRepo', () => {
  it('uses a code once, before it expires', () =>
    withRollback(async (db) => {
      const ann = (await accountRepo(db).createWithPassword('ann@example.com', 'hash'))!;
      const repo = appConnectionRepo(db);
      const code = { accountId: ann.id, challenge: 'c', name: 'Laptop' };
      await repo.addCode('one', code, later());
      expect(await repo.takeCode('one')).toEqual(code);
      expect(await repo.takeCode('one')).toBeNull();
      await repo.addCode('old', code, new Date(Date.now() - 1000));
      expect(await repo.takeCode('old')).toBeNull();
    }));

  it('finds a connection by its token and removes only its own account’s', () =>
    withRollback(async (db) => {
      const accounts = accountRepo(db);
      const ann = (await accounts.createWithPassword('ann@example.com', 'hash'))!;
      const bob = (await accounts.createWithPassword('bob@example.com', 'hash'))!;
      const repo = appConnectionRepo(db);
      await repo.add(ann.id, 't', 'Laptop');
      const used = (await repo.use('t'))!;
      expect(used.accountId).toBe(ann.id);
      expect(await repo.use('other')).toBeNull();
      expect(await repo.list(ann.id)).toMatchObject([{ id: used.id, name: 'Laptop' }]);
      expect(await repo.list(bob.id)).toEqual([]);
      expect(await repo.remove(bob.id, used.id)).toBe(false);
      expect(await repo.remove(ann.id, used.id)).toBe(true);
      expect(await repo.use('t')).toBeNull();
    }));

  it('disconnects the apps when the password changes', () =>
    withRollback(async (db) => {
      const accounts = accountRepo(db);
      const ann = (await accounts.createWithPassword('ann@example.com', 'hash'))!;
      const repo = appConnectionRepo(db);
      await repo.add(ann.id, 't', 'Laptop');
      await repo.addCode('pending', { accountId: ann.id, challenge: 'c', name: 'PC' }, later());
      expect(await accounts.replacePassword(ann.id, 'wrong', 'new')).toBe(false);
      expect(await repo.list(ann.id)).toHaveLength(1);
      expect(await accounts.replacePassword(ann.id, 'hash', 'new')).toBe(true);
      expect(await repo.list(ann.id)).toEqual([]);
      expect(await repo.takeCode('pending')).toBeNull();
      await repo.add(ann.id, 't2', 'Laptop');
      await accounts.setPassword(ann.id, 'reset');
      expect(await repo.list(ann.id)).toEqual([]);
    }));
});
