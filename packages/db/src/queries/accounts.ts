import { and, eq, gt, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import {
  accounts,
  appCodes,
  appConnections,
  emailTokens,
  type Account,
} from '../schema/accounts.js';
import { deviceTokens, players, verificationCodes } from '../schema/players.js';
import { playerColumns, type PlayerRow } from './players.js';

export type AccountProvider = 'google' | 'lichess';
export type EmailTokenKind = 'verify' | 'reset';
export type EmailChange = { accountId: string; email: string } | 'taken' | null;

export interface OwnCoachKey {
  sealed: string;
  hint: string;
  baseUrl: string;
  modelFast: string;
  modelDeep: string | null;
}

export const NO_COACH_KEY = {
  coachKey: null,
  coachKeyHint: null,
  coachBaseUrl: null,
  coachModelFast: null,
  coachModelDeep: null,
} as const;

export interface AccountRepo {
  /** Null when the email already has an account. */
  createWithPassword(email: string, passwordHash: string): Promise<Account | null>;
  /** On the desktop app: a row for the online account, so that its players can point at it. */
  ensure(accountId: string): Promise<void>;
  byEmail(email: string): Promise<Account | null>;
  byId(accountId: string): Promise<Account | null>;
  setPassword(accountId: string, passwordHash: string): Promise<void>;
  /** Sets the password only while the stored hash is still `current`; false otherwise. */
  replacePassword(
    accountId: string,
    current: string | null,
    passwordHash: string,
  ): Promise<boolean>;
  markEmailVerified(accountId: string): Promise<void>;
  /**
   * A password reset proved the inbox. The first time it verifies the email, it also drops the
   * providers and coach key added before, which whoever typed the address may have set.
   */
  takeOver(accountId: string): Promise<void>;
  addEmailToken(
    accountId: string,
    kind: EmailTokenKind,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /**
   * Uses the token up with the account's others of its kind; null when it is unknown or expired.
   * One of another kind is kept, and so is one sent to another account than `accountId`.
   */
  takeEmailToken(
    tokenHash: string,
    kind: EmailTokenKind,
    accountId?: string,
  ): Promise<string | null>;
  /**
   * The account signed in with this provider; else the one whose email was verified and matches
   * the provider's, which gets the provider linked; else a new one. `email` must be one the
   * provider verified.
   */
  signInWith(provider: AccountProvider, subject: string, email: string | null): Promise<Account>;
  /**
   * Links the provider to the account; false when another account already has it, or this one
   * has another of that provider's.
   */
  link(accountId: string, provider: AccountProvider, subject: string): Promise<boolean>;
  /** False when the provider is the account's last way to sign in, so it stays linked. */
  unlink(accountId: string, provider: AccountProvider): Promise<boolean>;
  /** Keeps only this request's link live: the address it confirms is the last one asked for. */
  requestEmailChange(
    accountId: string,
    email: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  /**
   * Moves the account to the token's address, now verified, and voids its other mail links,
   * which went to the old one. 'taken' when another account has the address by then.
   */
  confirmEmailChange(tokenHash: string): Promise<EmailChange>;
  setVerificationCode(
    playerId: string,
    accountId: string,
    code: string,
    expiresAt: Date,
  ): Promise<void>;
  verificationCode(playerId: string, accountId: string): Promise<string | null>;
  /**
   * The player now belongs to the account: devices without it can only view. A claim proved on
   * the site drops the player's device tokens, which would edit it again once it is released,
   * except the claiming device's own.
   */
  claimPlayer(
    accountId: string,
    playerId: string,
    proved?: { keepTokenHash: string | null },
  ): Promise<void>;
  /**
   * The player and its data stay, and its device tokens can edit again. False when the account
   * does not own it.
   */
  releasePlayer(accountId: string, playerId: string): Promise<boolean>;
  players(accountId: string): Promise<PlayerRow[]>;
  owns(accountId: string, playerId: string): Promise<boolean>;
  setCoachKey(accountId: string, key: OwnCoachKey | null): Promise<void>;
  remove(accountId: string): Promise<void>;
}

const isUniqueViolation = (err: unknown): boolean =>
  !!err &&
  typeof err === 'object' &&
  ((err as { code?: unknown }).code === '23505' ||
    isUniqueViolation((err as { cause?: unknown }).cause));

const column = { google: accounts.googleSub, lichess: accounts.lichessId } as const;
const field = { google: 'googleSub', lichess: 'lichessId' } as const;
const other = { google: 'lichess', lichess: 'google' } as const;

export function accountRepo(db: Db): AccountRepo {
  const one = async (where: ReturnType<typeof eq>) =>
    (await db.select().from(accounts).where(where))[0] ?? null;

  // A new password means the old one may have leaked: what was asked or connected with it goes.
  const dropGrants = async (accountId: string) => {
    await db
      .delete(emailTokens)
      .where(and(eq(emailTokens.accountId, accountId), eq(emailTokens.kind, 'email')));
    await db.delete(appCodes).where(eq(appCodes.accountId, accountId));
    await db.delete(appConnections).where(eq(appConnections.accountId, accountId));
  };

  return {
    async createWithPassword(email, passwordHash) {
      const [row] = await db
        .insert(accounts)
        .values({ email: email.toLowerCase(), passwordHash })
        .onConflictDoNothing()
        .returning();
      return row ?? null;
    },
    async ensure(accountId) {
      await db.insert(accounts).values({ id: accountId }).onConflictDoNothing();
    },
    byEmail: (email) => one(eq(accounts.email, email.toLowerCase())),
    byId: (accountId) => one(eq(accounts.id, accountId)),
    async setPassword(accountId, passwordHash) {
      await db.update(accounts).set({ passwordHash }).where(eq(accounts.id, accountId));
      await dropGrants(accountId);
    },
    async replacePassword(accountId, current, passwordHash) {
      const replaced = await db
        .update(accounts)
        .set({ passwordHash })
        .where(
          and(
            eq(accounts.id, accountId),
            current === null ? isNull(accounts.passwordHash) : eq(accounts.passwordHash, current),
          ),
        )
        .returning({ id: accounts.id });
      if (!replaced.length) return false;
      await dropGrants(accountId);
      return true;
    },
    async markEmailVerified(accountId) {
      await db
        .update(accounts)
        .set({ emailVerifiedAt: sql`now()` })
        .where(and(eq(accounts.id, accountId), isNull(accounts.emailVerifiedAt)));
    },
    async takeOver(accountId) {
      await db
        .update(accounts)
        .set({
          emailVerifiedAt: sql`now()`,
          googleSub: null,
          lichessId: null,
          ...NO_COACH_KEY,
        })
        .where(and(eq(accounts.id, accountId), isNull(accounts.emailVerifiedAt)));
    },
    async addEmailToken(accountId, kind, tokenHash, expiresAt) {
      await db.insert(emailTokens).values({ tokenHash, accountId, kind, expiresAt });
    },
    async takeEmailToken(tokenHash, kind, accountId) {
      const [row] = await db
        .delete(emailTokens)
        .where(
          and(
            eq(emailTokens.tokenHash, tokenHash),
            eq(emailTokens.kind, kind),
            accountId ? eq(emailTokens.accountId, accountId) : undefined,
          ),
        )
        .returning();
      if (!row || row.expiresAt <= new Date()) return null;
      await db
        .delete(emailTokens)
        .where(and(eq(emailTokens.accountId, row.accountId), eq(emailTokens.kind, kind)));
      return row.accountId;
    },
    async signInWith(provider, subject, email) {
      const known = await one(eq(column[provider], subject));
      if (known) return known;
      const address = email?.toLowerCase() ?? null;
      if (address) {
        const [linked] = await db
          .update(accounts)
          .set({ [field[provider]]: subject })
          .where(
            and(
              eq(accounts.email, address),
              isNotNull(accounts.emailVerifiedAt),
              isNull(column[provider]),
            ),
          )
          .returning();
        if (linked) return linked;
      }
      const create = async (email: string | null) => {
        const [row] = await db
          .insert(accounts)
          .values({ email, emailVerifiedAt: email ? new Date() : null, [field[provider]]: subject })
          .onConflictDoNothing()
          .returning();
        return row;
      };
      const free = !!address && !(await one(eq(accounts.email, address)));
      const created = await create(free ? address : null);
      if (created) return created;
      // A parallel sign-in created this account, or took the email, after the reads above.
      return (await one(eq(column[provider], subject))) ?? (await create(null))!;
    },
    async link(accountId, provider, subject) {
      const owner = await one(eq(column[provider], subject));
      if (owner) return owner.id === accountId;
      try {
        const linked = await db
          .update(accounts)
          .set({ [field[provider]]: subject })
          .where(and(eq(accounts.id, accountId), isNull(column[provider])))
          .returning({ id: accounts.id });
        return linked.length > 0;
      } catch (err) {
        // Another account linked this subject after the read above.
        if (isUniqueViolation(err)) return false;
        throw err;
      }
    },
    async unlink(accountId, provider) {
      const unlinked = await db
        .update(accounts)
        .set({ [field[provider]]: null })
        .where(
          and(
            eq(accounts.id, accountId),
            or(
              isNull(column[provider]),
              isNotNull(accounts.passwordHash),
              isNotNull(column[other[provider]]),
            ),
          ),
        )
        .returning({ id: accounts.id });
      return unlinked.length > 0;
    },
    async requestEmailChange(accountId, email, tokenHash, expiresAt) {
      await db.transaction(async (tx) => {
        await tx
          .delete(emailTokens)
          .where(and(eq(emailTokens.accountId, accountId), eq(emailTokens.kind, 'email')));
        await tx
          .insert(emailTokens)
          .values({ tokenHash, accountId, kind: 'email', email: email.toLowerCase(), expiresAt });
      });
    },
    async confirmEmailChange(tokenHash) {
      const [row] = await db
        .delete(emailTokens)
        .where(and(eq(emailTokens.tokenHash, tokenHash), eq(emailTokens.kind, 'email')))
        .returning();
      if (!row?.email || row.expiresAt <= new Date()) return null;
      const email = row.email;
      try {
        // Its own transaction, so a taken address rolls back only this update.
        await db.transaction((tx) =>
          tx
            .update(accounts)
            .set({ email, emailVerifiedAt: sql`now()` })
            .where(eq(accounts.id, row.accountId)),
        );
      } catch (err) {
        if (isUniqueViolation(err)) return 'taken';
        throw err;
      }
      await db.delete(emailTokens).where(eq(emailTokens.accountId, row.accountId));
      return { accountId: row.accountId, email };
    },
    async setVerificationCode(playerId, accountId, code, expiresAt) {
      await db
        .insert(verificationCodes)
        .values({ playerId, accountId, code, expiresAt })
        .onConflictDoUpdate({
          target: [verificationCodes.playerId, verificationCodes.accountId],
          set: { code, expiresAt },
        });
    },
    async verificationCode(playerId, accountId) {
      const [row] = await db
        .select({ code: verificationCodes.code })
        .from(verificationCodes)
        .where(
          and(
            eq(verificationCodes.playerId, playerId),
            eq(verificationCodes.accountId, accountId),
            gt(verificationCodes.expiresAt, sql`now()`),
          ),
        );
      return row?.code ?? null;
    },
    async claimPlayer(accountId, playerId, proved) {
      await db.transaction(async (tx) => {
        await tx
          .update(players)
          .set({ accountId, verifiedAt: sql`now()` })
          .where(eq(players.id, playerId));
        await tx.delete(verificationCodes).where(eq(verificationCodes.playerId, playerId));
        if (proved) {
          const keep = proved.keepTokenHash;
          await tx
            .delete(deviceTokens)
            .where(
              and(
                eq(deviceTokens.playerId, playerId),
                keep ? ne(deviceTokens.tokenHash, keep) : undefined,
              ),
            );
        }
      });
    },
    async releasePlayer(accountId, playerId) {
      const rows = await db
        .update(players)
        .set({ accountId: null, verifiedAt: null })
        .where(and(eq(players.id, playerId), eq(players.accountId, accountId)))
        .returning({ id: players.id });
      return rows.length > 0;
    },
    players: (accountId) =>
      db
        .select(playerColumns)
        .from(players)
        .where(eq(players.accountId, accountId))
        .orderBy(players.createdAt),
    async owns(accountId, playerId) {
      const [row] = await db
        .select({ id: players.id })
        .from(players)
        .where(and(eq(players.id, playerId), eq(players.accountId, accountId)));
      return !!row;
    },
    async setCoachKey(accountId, key) {
      await db
        .update(accounts)
        .set(
          key
            ? {
                coachKey: key.sealed,
                coachKeyHint: key.hint,
                coachBaseUrl: key.baseUrl,
                coachModelFast: key.modelFast,
                coachModelDeep: key.modelDeep,
              }
            : NO_COACH_KEY,
        )
        .where(eq(accounts.id, accountId));
    },
    async remove(accountId) {
      await db.delete(accounts).where(eq(accounts.id, accountId));
    },
  };
}
