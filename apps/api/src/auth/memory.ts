import { randomUUID } from 'node:crypto';
import {
  NO_COACH_KEY,
  type Account,
  type AccountProvider,
  type AccountRepo,
  type AppCode,
  type AppConnection,
  type AppConnectionRepo,
  type OwnCoachKey,
  type PlayerRepo,
  type PlayerRow,
} from '@sparring/db';

export function memoryAccountRepo(players: {
  rows: PlayerRow[];
  dropTokens?(playerId: string, keep: string | null): void;
}) {
  const accounts: Account[] = [];
  const tokens = new Map<
    string,
    { accountId: string; kind: string; expiresAt: Date; email?: string }
  >();
  const owners = new Map<string, string>();
  const codes = new Map<string, { code: string; expiresAt: Date }>();
  const byId = (id: string) => accounts.find((a) => a.id === id) ?? null;
  const dropEmailChange = (accountId: string) => {
    for (const [hash, token] of tokens) {
      if (token.accountId === accountId && token.kind === 'email') tokens.delete(hash);
    }
  };
  const field = { google: 'googleSub', lichess: 'lichessId' } as const;
  const create = (fields: Partial<Account>) => {
    const account: Account = {
      id: `a${accounts.length + 1}`,
      email: null,
      passwordHash: null,
      emailVerifiedAt: null,
      googleSub: null,
      lichessId: null,
      ...NO_COACH_KEY,
      createdAt: new Date(0),
      updatedAt: new Date(0),
      ...fields,
    };
    accounts.push(account);
    return account;
  };

  const repo = {
    accounts,
    owners,
    codes,
    async createWithPassword(email, passwordHash) {
      const address = email.toLowerCase();
      if (accounts.some((a) => a.email === address)) return null;
      return create({ email: address, passwordHash });
    },
    ensure: async () => {},
    byEmail: async (email) => accounts.find((a) => a.email === email.toLowerCase()) ?? null,
    byId: async (accountId) => byId(accountId),
    async setPassword(accountId, passwordHash) {
      const account = byId(accountId);
      if (account) account.passwordHash = passwordHash;
      dropEmailChange(accountId);
    },
    async replacePassword(accountId, current, passwordHash) {
      const account = byId(accountId);
      if (!account || account.passwordHash !== current) return false;
      account.passwordHash = passwordHash;
      dropEmailChange(accountId);
      return true;
    },
    async markEmailVerified(accountId) {
      const account = byId(accountId);
      if (account) account.emailVerifiedAt ??= new Date(0);
    },
    async takeOver(accountId) {
      const account = byId(accountId);
      if (account && !account.emailVerifiedAt) {
        Object.assign(account, {
          emailVerifiedAt: new Date(0),
          googleSub: null,
          lichessId: null,
          ...NO_COACH_KEY,
        });
      }
    },
    async addEmailToken(accountId, kind, tokenHash, expiresAt) {
      tokens.set(tokenHash, { accountId, kind, expiresAt });
    },
    async takeEmailToken(tokenHash, kind, accountId) {
      const token = tokens.get(tokenHash);
      if (token?.kind !== kind || (accountId && token.accountId !== accountId)) return null;
      tokens.delete(tokenHash);
      if (token.expiresAt <= new Date()) return null;
      for (const [hash, other] of tokens) {
        if (other.accountId === token.accountId && other.kind === kind) tokens.delete(hash);
      }
      return token.accountId;
    },
    async requestEmailChange(accountId, email, tokenHash, expiresAt) {
      dropEmailChange(accountId);
      tokens.set(tokenHash, { accountId, kind: 'email', expiresAt, email: email.toLowerCase() });
    },
    async confirmEmailChange(tokenHash) {
      const token = tokens.get(tokenHash);
      if (token?.kind !== 'email' || !token.email) return null;
      tokens.delete(tokenHash);
      if (token.expiresAt <= new Date()) return null;
      if (accounts.some((a) => a.email === token.email)) return 'taken';
      Object.assign(byId(token.accountId)!, { email: token.email, emailVerifiedAt: new Date(0) });
      for (const [hash, other] of tokens) {
        if (other.accountId === token.accountId) tokens.delete(hash);
      }
      return { accountId: token.accountId, email: token.email };
    },
    async setVerificationCode(playerId, accountId, code, expiresAt) {
      codes.set(`${playerId}:${accountId}`, { code, expiresAt });
    },
    async verificationCode(playerId, accountId) {
      const live = codes.get(`${playerId}:${accountId}`);
      return live && live.expiresAt > new Date() ? live.code : null;
    },
    async claimPlayer(accountId, playerId, proved) {
      owners.set(playerId, accountId);
      if (proved) players.dropTokens?.(playerId, proved.keepTokenHash);
      for (const key of codes.keys()) if (key.startsWith(`${playerId}:`)) codes.delete(key);
    },
    async signInWith(provider: AccountProvider, subject: string, email: string | null) {
      const known = accounts.find((a) => a[field[provider]] === subject);
      if (known) return known;
      const match = accounts.find((a) => email && a.email === email && a.emailVerifiedAt);
      if (match && !match[field[provider]]) {
        match[field[provider]] = subject;
        return match;
      }
      const free = !!email && !accounts.some((a) => a.email === email);
      return create({
        email: free ? email : null,
        emailVerifiedAt: free ? new Date(0) : null,
        [field[provider]]: subject,
      });
    },
    async link(accountId: string, provider: AccountProvider, subject: string) {
      const owner = accounts.find((a) => a[field[provider]] === subject);
      if (owner) return owner.id === accountId;
      const account = byId(accountId);
      if (!account || account[field[provider]]) return false;
      account[field[provider]] = subject;
      return true;
    },
    async unlink(accountId: string, provider: AccountProvider) {
      const account = byId(accountId);
      if (!account) return false;
      const rest =
        account.passwordHash ?? account[field[provider === 'google' ? 'lichess' : 'google']];
      if (account[field[provider]] && !rest) return false;
      account[field[provider]] = null;
      return true;
    },
    async setCoachKey(accountId: string, key: OwnCoachKey | null) {
      const account = byId(accountId);
      if (!account) return;
      Object.assign(
        account,
        key
          ? {
              coachKey: key.sealed,
              coachKeyHint: key.hint,
              coachBaseUrl: key.baseUrl,
              coachModelFast: key.modelFast,
              coachModelDeep: key.modelDeep,
            }
          : NO_COACH_KEY,
      );
    },
    async remove(accountId: string) {
      accounts.splice(
        accounts.findIndex((a) => a.id === accountId),
        1,
      );
      for (const [playerId, owner] of owners) if (owner === accountId) owners.delete(playerId);
    },
    players: async (accountId) => players.rows.filter((p) => owners.get(p.id) === accountId),
    async releasePlayer(accountId, playerId) {
      if (owners.get(playerId) !== accountId) return false;
      owners.delete(playerId);
      return true;
    },
    owns: async (accountId, playerId) => owners.get(playerId) === accountId,
  } satisfies Partial<AccountRepo> & Record<string, unknown>;
  return repo;
}

/** Device tokens stop editing a player once an account owns it, as `playerRepo` does. */
export function ownedTokens(
  players: Pick<PlayerRepo, 'tokenOwner'>,
  owners: Map<string, string>,
): Pick<PlayerRepo, 'tokenOwner'> {
  return {
    async tokenOwner(tokenHash) {
      const playerId = await players.tokenOwner(tokenHash);
      return playerId && !owners.has(playerId) ? playerId : null;
    },
  };
}

export function memoryAppConnectionRepo(): AppConnectionRepo {
  const codes = new Map<string, AppCode & { expiresAt: Date }>();
  const connections: (AppConnection & { accountId: string; tokenHash: string })[] = [];
  return {
    async addCode(codeHash, code, expiresAt) {
      codes.set(codeHash, { ...code, expiresAt });
    },
    async takeCode(codeHash) {
      const code = codes.get(codeHash);
      codes.delete(codeHash);
      if (!code || code.expiresAt <= new Date()) return null;
      const { accountId, challenge, name } = code;
      return { accountId, challenge, name };
    },
    async add(accountId, tokenHash, name) {
      const at = new Date();
      connections.push({
        id: randomUUID(),
        accountId,
        tokenHash,
        name,
        createdAt: at,
        lastUsedAt: at,
      });
    },
    use: async (tokenHash) => connections.find((c) => c.tokenHash === tokenHash) ?? null,
    list: async (accountId) =>
      connections
        .filter((c) => c.accountId === accountId)
        .map(({ id, name, createdAt, lastUsedAt }) => ({ id, name, createdAt, lastUsedAt })),
    async remove(accountId, id) {
      const at = connections.findIndex((c) => c.id === id && c.accountId === accountId);
      if (at >= 0) connections.splice(at, 1);
      return at >= 0;
    },
  };
}
