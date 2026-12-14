import { describe, expect, it } from 'vitest';
import { deviceTokens, players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { accountRepo, NO_COACH_KEY, type OwnCoachKey } from './accounts.js';
import { playerRepo } from './players.js';

const OWN_KEY: OwnCoachKey = {
  sealed: 'v1.sealed',
  hint: 'AbCd',
  baseUrl: 'https://api.example.com/v1',
  modelFast: 'fast-1',
  modelDeep: null,
};

describe.skipIf(!testDatabaseUrl)('accountRepo', () => {
  it('creates one password account per email, whatever its case', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = await repo.createWithPassword('Ann@Example.com', 'hash');
      expect(ann).toMatchObject({ email: 'ann@example.com', emailVerifiedAt: null });
      expect(await repo.createWithPassword('ann@example.com', 'other')).toBeNull();
      expect((await repo.byEmail('ANN@example.com'))?.id).toBe(ann!.id);
    }));

  it('uses an email token once, for its kind only, before it expires', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      const later = new Date(Date.now() + 60_000);
      await repo.addEmailToken(ann.id, 'verify', 'v', later);
      await repo.addEmailToken(ann.id, 'reset', 'old', new Date(Date.now() - 1000));
      expect(await repo.takeEmailToken('v', 'reset')).toBeNull();
      expect(await repo.takeEmailToken('v', 'verify')).toBe(ann.id);
      await repo.addEmailToken(ann.id, 'verify', 'v2', later);
      expect(await repo.takeEmailToken('v2', 'verify')).toBe(ann.id);
      expect(await repo.takeEmailToken('v2', 'verify')).toBeNull();
      expect(await repo.takeEmailToken('old', 'reset')).toBeNull();

      await repo.addEmailToken(ann.id, 'reset', 'r1', later);
      await repo.addEmailToken(ann.id, 'reset', 'r2', later);
      await repo.addEmailToken(ann.id, 'verify', 'v3', later);
      expect(await repo.takeEmailToken('r2', 'reset')).toBe(ann.id);
      expect(await repo.takeEmailToken('r1', 'reset')).toBeNull();
      expect(await repo.takeEmailToken('v3', 'verify')).toBe(ann.id);

      const bob = (await repo.createWithPassword('bob@example.com', 'hash'))!;
      await repo.addEmailToken(ann.id, 'verify', 'v4', later);
      expect(await repo.takeEmailToken('v4', 'verify', bob.id)).toBeNull();
      expect(await repo.takeEmailToken('v4', 'verify', ann.id)).toBe(ann.id);
    }));

  it('changes the email through the last link sent, voiding the links sent before', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      const later = new Date(Date.now() + 60_000);
      await repo.addEmailToken(ann.id, 'reset', 'reset', later);
      await repo.requestEmailChange(ann.id, 'old-ask@example.com', 'first', later);
      await repo.requestEmailChange(ann.id, 'Ann@New.example', 'second', later);
      expect(await repo.confirmEmailChange('first')).toBeNull();
      expect(await repo.takeEmailToken('second', 'verify')).toBeNull();
      expect(await repo.confirmEmailChange('second')).toEqual({
        accountId: ann.id,
        email: 'ann@new.example',
      });
      expect(await repo.byId(ann.id)).toMatchObject({
        email: 'ann@new.example',
        emailVerifiedAt: expect.any(Date),
      });
      expect(await repo.takeEmailToken('reset', 'reset')).toBeNull();
      expect(await repo.confirmEmailChange('second')).toBeNull();

      await repo.requestEmailChange(ann.id, 'late@example.com', 'late', new Date(Date.now() - 1));
      expect(await repo.confirmEmailChange('late')).toBeNull();

      const bob = (await repo.createWithPassword('bob@example.com', 'hash'))!;
      await repo.requestEmailChange(bob.id, 'ann@new.example', 'clash', later);
      expect(await repo.confirmEmailChange('clash')).toBe('taken');
      expect((await repo.byId(bob.id))?.email).toBe('bob@example.com');
    }));

  it('joins a provider to an account only through a verified email', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const unverified = (await repo.createWithPassword('eve@example.com', 'hash'))!;
      const google = await repo.signInWith('google', 'g-1', 'eve@example.com');
      expect(google.id).not.toBe(unverified.id);
      expect(google.email).toBeNull();
      expect((await repo.signInWith('google', 'g-1', null)).id).toBe(google.id);

      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      await repo.markEmailVerified(ann.id);
      expect((await repo.signInWith('google', 'g-2', 'Ann@example.com')).id).toBe(ann.id);

      const fresh = await repo.signInWith('lichess', 'bob', null);
      expect(fresh).toMatchObject({ email: null, lichessId: 'bob' });
      expect(await repo.link(ann.id, 'lichess', 'bob')).toBe(false);
      expect(await repo.link(ann.id, 'lichess', 'ann')).toBe(true);
      expect((await repo.byId(ann.id))?.lichessId).toBe('ann');
    }));

  it('unlinks a provider unless it is the last way to sign in', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const lone = await repo.signInWith('lichess', 'lone', null);
      expect(await repo.unlink(lone.id, 'lichess')).toBe(false);
      expect(await repo.unlink(lone.id, 'google')).toBe(true);
      await repo.link(lone.id, 'google', 'g-lone');
      expect(await repo.unlink(lone.id, 'lichess')).toBe(true);
      expect(await repo.byId(lone.id)).toMatchObject({ lichessId: null, googleSub: 'g-lone' });
      expect(await repo.unlink(lone.id, 'google')).toBe(false);

      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      await repo.link(ann.id, 'google', 'g-ann');
      expect(await repo.unlink(ann.id, 'google')).toBe(true);
      expect((await repo.byId(ann.id))?.googleSub).toBeNull();
    }));

  it('replaces a password only while it is the one checked', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'old'))!;
      expect(await repo.replacePassword(ann.id, null, 'new')).toBe(false);
      expect(await repo.replacePassword(ann.id, 'stale', 'new')).toBe(false);
      expect(await repo.replacePassword(ann.id, 'old', 'new')).toBe(true);
      expect((await repo.byId(ann.id))?.passwordHash).toBe('new');

      const lone = await repo.signInWith('lichess', 'lone', null);
      expect(await repo.replacePassword(lone.id, 'old', 'first')).toBe(false);
      expect(await repo.replacePassword(lone.id, null, 'first')).toBe(true);
      expect((await repo.byId(lone.id))?.passwordHash).toBe('first');
    }));

  it('voids a pending email change when the password is replaced or reset', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'old'))!;
      const later = new Date(Date.now() + 60_000);
      await repo.addEmailToken(ann.id, 'verify', 'verify', later);
      await repo.requestEmailChange(ann.id, 'thief@example.com', 'asked', later);
      expect(await repo.replacePassword(ann.id, 'stale', 'new')).toBe(false);
      expect(await repo.replacePassword(ann.id, 'old', 'new')).toBe(true);
      expect(await repo.confirmEmailChange('asked')).toBeNull();
      expect(await repo.takeEmailToken('verify', 'verify')).toBe(ann.id);

      await repo.requestEmailChange(ann.id, 'thief@example.com', 'again', later);
      await repo.setPassword(ann.id, 'reset');
      expect(await repo.confirmEmailChange('again')).toBeNull();
      expect((await repo.byId(ann.id))?.email).toBe('ann@example.com');
    }));

  it('signs in twice at once with one new provider account', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const [a, b] = await Promise.all([
        repo.signInWith('lichess', 'race', 'race@example.com'),
        repo.signInWith('lichess', 'race', 'race@example.com'),
      ]);
      expect(a.id).toBe(b.id);
      expect(a.email).toBe('race@example.com');
    }));

  it('hands a verified player to the account and stops its device tokens from editing', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const playersRepo = playerRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-ann',
          chesscomUsername: 'rollback-ann',
          displayName: 'rollback-ann',
        })
        .returning();
      await db.insert(deviceTokens).values({ tokenHash: 'device', playerId: player!.id });
      expect(await playersRepo.tokenOwner('device')).toBe(player!.id);

      await repo.setVerificationCode(
        player!.id,
        ann.id,
        'sparring-AB12',
        new Date(Date.now() + 60_000),
      );
      const bob = (await repo.createWithPassword('bob@example.com', 'hash'))!;
      const soon = new Date(Date.now() + 60_000);
      await repo.setVerificationCode(player!.id, bob.id, 'sparring-CD34', soon);
      await repo.setVerificationCode(player!.id, bob.id, 'sparring-EF56', soon);
      expect(await repo.verificationCode(player!.id, ann.id)).toBe('sparring-AB12');
      expect(await repo.verificationCode(player!.id, bob.id)).toBe('sparring-EF56');
      await repo.claimPlayer(ann.id, player!.id);
      expect(await repo.verificationCode(player!.id, ann.id)).toBeNull();
      expect(await repo.verificationCode(player!.id, bob.id)).toBeNull();
      expect(await repo.owns(ann.id, player!.id)).toBe(true);
      expect((await repo.players(ann.id)).map((p) => p.chesscomUsername)).toEqual(['rollback-ann']);
      expect(await playersRepo.tokenOwner('device')).toBeNull();

      await repo.remove(ann.id);
      expect(await playersRepo.tokenOwner('device')).toBe(player!.id);
    }));

  it('drops the other device tokens of a player claimed through the site', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const playersRepo = playerRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-ann',
          chesscomUsername: 'rollback-ann',
          displayName: 'rollback-ann',
        })
        .returning();
      await db.insert(deviceTokens).values([
        { tokenHash: 'stranger', playerId: player!.id },
        { tokenHash: 'mine', playerId: player!.id },
      ]);
      await repo.claimPlayer(ann.id, player!.id, { keepTokenHash: 'mine' });
      expect(await repo.releasePlayer(ann.id, player!.id)).toBe(true);
      expect(await playersRepo.tokenOwner('stranger')).toBeNull();
      expect(await playersRepo.tokenOwner('mine')).toBe(player!.id);
    }));

  it('releases a player back to its device tokens, for its own account only', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const playersRepo = playerRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      const bob = (await repo.createWithPassword('bob@example.com', 'hash'))!;
      const [player] = await db
        .insert(players)
        .values({
          handle: 'rollback-ann',
          chesscomUsername: 'rollback-ann',
          displayName: 'rollback-ann',
        })
        .returning();
      await db.insert(deviceTokens).values({ tokenHash: 'device', playerId: player!.id });
      await repo.claimPlayer(ann.id, player!.id);

      expect(await repo.releasePlayer(bob.id, player!.id)).toBe(false);
      expect(await repo.owns(ann.id, player!.id)).toBe(true);
      expect(await repo.releasePlayer(ann.id, player!.id)).toBe(true);
      expect(await repo.owns(ann.id, player!.id)).toBe(false);
      expect(await repo.players(ann.id)).toEqual([]);
      expect(await playersRepo.tokenOwner('device')).toBe(player!.id);
      expect(await playersRepo.findByHandle('rollback-ann')).toMatchObject({ id: player!.id });
      expect(await repo.releasePlayer(ann.id, player!.id)).toBe(false);
    }));

  it('saves a sealed coach key with its endpoint and clears it all', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      expect(ann).toMatchObject(NO_COACH_KEY);
      await repo.setCoachKey(ann.id, OWN_KEY);
      expect(await repo.byId(ann.id)).toMatchObject({
        coachKey: 'v1.sealed',
        coachKeyHint: 'AbCd',
        coachBaseUrl: 'https://api.example.com/v1',
        coachModelFast: 'fast-1',
        coachModelDeep: null,
      });
      await repo.setCoachKey(ann.id, null);
      expect(await repo.byId(ann.id)).toMatchObject(NO_COACH_KEY);
    }));

  it('takes an unverified account over for the inbox, dropping what was linked before', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const eve = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      await repo.link(eve.id, 'lichess', 'eve');
      await repo.setCoachKey(eve.id, OWN_KEY);
      await repo.takeOver(eve.id);
      const ann = (await repo.byId(eve.id))!;
      expect(ann).toMatchObject({ lichessId: null, ...NO_COACH_KEY });
      expect(ann.emailVerifiedAt).not.toBeNull();

      await repo.link(ann.id, 'lichess', 'ann');
      await repo.takeOver(ann.id);
      expect((await repo.byId(ann.id))?.lichessId).toBe('ann');
    }));

  it('links a provider only where the account has none', () =>
    withRollback(async (db) => {
      const repo = accountRepo(db);
      const ann = (await repo.createWithPassword('ann@example.com', 'hash'))!;
      expect(await repo.link(ann.id, 'lichess', 'ann')).toBe(true);
      expect(await repo.link(ann.id, 'lichess', 'other')).toBe(false);
      expect((await repo.byId(ann.id))?.lichessId).toBe('ann');

      // As if another account linked the subject between the owner read and the update.
      const bob = (await repo.createWithPassword('bob@example.com', 'hash'))!;
      const late = accountRepo(
        new Proxy(db, {
          get: (target, key, receiver) =>
            key === 'select'
              ? () => ({ from: () => ({ where: async () => [] }) })
              : Reflect.get(target, key, receiver),
        }),
      );
      expect(await late.link(bob.id, 'lichess', 'ann')).toBe(false);
    }));
});
