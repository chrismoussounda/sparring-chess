import type { Account, AccountRepo, PlayerRepo, PlayerRow } from '@sparring/db';

/** Accounts in memory, for route tests; `owners` maps a claimed player to its account. */
export function memoryAccountRepo(players: { rows: PlayerRow[] }) {
  const accounts: Account[] = [];
  const tokens = new Map<string, { accountId: string; kind: string; expiresAt: Date }>();
  const owners = new Map<string, string>();
  const codes = new Map<string, { code: string; expiresAt: Date }>();
  const byId = (id: string) => accounts.find((a) => a.id === id) ?? null;

  const repo = {
    accounts,
    owners,
    codes,
    async createWithPassword(email, passwordHash) {
      const address = email.toLowerCase();
      if (accounts.some((a) => a.email === address)) return null;
      const account: Account = {
        id: `a${accounts.length + 1}`,
        email: address,
        passwordHash,
        emailVerifiedAt: null,
        googleSub: null,
        lichessId: null,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      };
      accounts.push(account);
      return account;
    },
    byEmail: async (email) => accounts.find((a) => a.email === email.toLowerCase()) ?? null,
    byId: async (accountId) => byId(accountId),
    async setPassword(accountId, passwordHash) {
      const account = byId(accountId);
      if (account) account.passwordHash = passwordHash;
    },
    async markEmailVerified(accountId) {
      const account = byId(accountId);
      if (account) account.emailVerifiedAt ??= new Date(0);
    },
    async addEmailToken(accountId, kind, tokenHash, expiresAt) {
      tokens.set(tokenHash, { accountId, kind, expiresAt });
    },
    async takeEmailToken(tokenHash, kind) {
      const token = tokens.get(tokenHash);
      tokens.delete(tokenHash);
      return token && token.kind === kind && token.expiresAt > new Date() ? token.accountId : null;
    },
    async setVerificationCode(playerId, accountId, code, expiresAt) {
      codes.set(`${playerId}:${accountId}`, { code, expiresAt });
    },
    async verificationCode(playerId, accountId) {
      const live = codes.get(`${playerId}:${accountId}`);
      return live && live.expiresAt > new Date() ? live.code : null;
    },
    async claimPlayer(accountId, playerId) {
      owners.set(playerId, accountId);
      for (const key of codes.keys()) if (key.startsWith(`${playerId}:`)) codes.delete(key);
    },
    players: async (accountId) => players.rows.filter((p) => owners.get(p.id) === accountId),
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
