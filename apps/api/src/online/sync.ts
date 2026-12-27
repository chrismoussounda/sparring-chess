import {
  syncPass,
  WEBSITE,
  type ChangesRepo,
  type HandleRename,
  type OnlineSyncRepo,
  type SyncPlayer,
  type SyncRejected,
} from '@sparring/db';
import type { Fetch } from '@sparring/import';
import {
  SYNC_PULL_LIMIT,
  SYNC_SCHEMA_HEADER,
  type OnlinePlayersView,
  type OnlineSyncView,
  type SyncPullResponse,
  type SyncPushResponse,
} from '@sparring/shared';
import type { SealedFile } from '../sealedFile.js';
import type { OnlineAccount } from './connection.js';

const TIMEOUT_MS = 60_000;
const CHECK_MS = 30_000;
const FULL_MS = 5 * 60_000;
const HEARD_MS = 20_000;
const BACKUP_MS = 30 * 86_400_000;

class SiteError extends Error {
  constructor(readonly status: number) {
    super(`the website answered ${status}`);
  }
}

export interface OnlineSyncDeps {
  connection: SealedFile<OnlineAccount>;
  siteUrl: string;
  repo: OnlineSyncRepo;
  changes: ChangesRepo;
  schema: string;
  fetch: Fetch;
  log: { warn(details: object, message: string): void };
  now?: () => number;
}

export interface OnlineSync {
  /** The accounts whose players the window may change: those synced here, the last one first. */
  accounts(): string[];
  /** Its first sync is complete: the app shows the players of the connected account. */
  ready(): boolean;
  view(): OnlineSyncView;
  /** Reads where the connected account stands, and goes on with a first sync that was cut. */
  resume(): Promise<void>;
  /** What the first sync would merge: nothing is merged before `sync`. */
  players(): Promise<OnlinePlayersView>;
  sync(): Promise<void>;
  /** Forgets the account here; its next first sync is shown and copied again. */
  disconnect(): Promise<void>;
  /**
   * Settles once the app has heard from the website since it started, or after a short wait: a
   * game the website already analysed is then not imported and analysed here too.
   */
  heard(): Promise<void>;
  /** Called regularly: syncs when something changed here, or after a while. */
  check(): Promise<void>;
}

/** Keeps the desktop app's data and the connected account's the same, in this process only. */
export function onlineSync(deps: OnlineSyncDeps): OnlineSync {
  const { connection, repo, changes } = deps;
  const now = deps.now ?? Date.now;
  let ready: string | null = null;
  let owners: string[] = [];
  let renames: HandleRename[] = [];
  let stop = new AbortController();
  let status: OnlineSyncView['state'] = 'review';
  let rows = 0;
  let syncedAt: Date | null = null;
  let running: Promise<void> | null = null;
  let triedAt = 0;
  let started = () => {};
  const resumed = new Promise<void>((resolve) => (started = resolve));

  async function call<T>(token: string, path: string, body?: object): Promise<T> {
    if (connection.current()?.token !== token) throw new Error('disconnected meanwhile');
    const response = await deps.fetch(`${deps.siteUrl}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        [SYNC_SCHEMA_HEADER]: deps.schema,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (!response.ok) throw new SiteError(response.status);
    return (await response.json()) as T;
  }

  async function forget(account: OnlineAccount) {
    if (connection.current()?.token === account.token) await connection.clear();
    ready = null;
    status = 'review';
    syncedAt = null;
    await repo.save(account.accountId, { mergedAt: null, acceptedAt: null });
  }

  async function dropOldBackup() {
    const at = await repo.backedUpAt();
    if (at && now() - at.getTime() > BACKUP_MS) await repo.dropBackup();
  }

  async function pass(account: OnlineAccount) {
    const { token, accountId } = account;
    status = 'running';
    rows = 0;
    triedAt = now();
    try {
      await dropOldBackup();
      const { acceptedAt, mergedAt } = await repo.state(accountId);
      if (!mergedAt && !acceptedAt) {
        const accepted = new Date(now());
        // A copy still kept is from before an earlier merge: the one worth going back to.
        if (!(await repo.backedUpAt())) {
          await repo.backup();
          await repo.save(accountId, { backupAt: accepted });
        }
        await repo.save(accountId, { acceptedAt: accepted });
      }
      await syncPass({
        accountId,
        local: repo,
        changes,
        remote: {
          pull: (since, device) => {
            const query = new URLSearchParams({ device, limit: String(SYNC_PULL_LIMIT) });
            if (since) query.set('since', since);
            return call<SyncPullResponse>(token, `/sync/pull?${query}`);
          },
          push: (device, page) =>
            call<SyncPushResponse>(token, '/sync/push', { device, changes: page }),
        },
        onProgress: (count) => (rows += count),
        onRejected: (rejected: SyncRejected[]) =>
          deps.log.warn({ rejected: rejected.slice(0, 20) }, 'the sync left rows out'),
      });
      if (connection.current()?.token !== token) return;
      ({ syncedAt, renames } = await repo.state(accountId));
      owners = await repo.accounts();
      ready = accountId;
      status = 'idle';
    } catch (err) {
      if (err instanceof SiteError && err.status === 401) return forget(account);
      if (connection.current()?.token !== token) return;
      // The merge may be done already, with only the sending cut short.
      ({ renames } = await repo.state(accountId));
      if (err instanceof SiteError) status = err.status === 409 ? 'version' : 'failed';
      // What `fetch` throws when it cannot reach the site, or when it gives up waiting.
      else if (err instanceof TypeError || (err as Error).name === 'TimeoutError') {
        status = 'offline';
      } else status = 'failed';
      if (status !== 'offline') deps.log.warn({ err }, 'the sync failed');
    }
  }

  async function sync() {
    const account = connection.current();
    if (!account) return;
    running ??= pass(account).finally(() => (running = null));
    await running;
  }

  return {
    accounts: () => owners,
    ready: () => !!ready && ready === connection.current()?.accountId,
    view: () => ({ state: status, rows, syncedAt: syncedAt?.toISOString() ?? null, renames }),
    async resume() {
      try {
        owners = await repo.accounts();
        await dropOldBackup();
        const account = connection.current();
        if (!account) return;
        const state = await repo.state(account.accountId);
        ({ syncedAt, renames } = state);
        ready = state.mergedAt ? account.accountId : null;
        status = state.mergedAt ? 'idle' : 'review';
        if (state.mergedAt || state.acceptedAt) await sync();
      } finally {
        started();
      }
    },
    heard: () =>
      Promise.race([
        resumed,
        new Promise<void>((resolve) => setTimeout(resolve, HEARD_MS).unref()),
      ]),
    async players() {
      const account = connection.current();
      if (!account) return { here: [], online: [] };
      const [here, online] = await Promise.all([
        repo.localPlayers(),
        call<SyncPlayer[]>(account.token, '/sync/players'),
      ]);
      return { here, online };
    },
    sync,
    async disconnect() {
      const account = connection.current();
      if (!account) return;
      await connection.clear();
      stop.abort();
      await running;
      stop = new AbortController();
      await forget(account);
    },
    async check() {
      const account = connection.current();
      if (!account || running || ready !== account.accountId) {
        // A first sync the player accepted goes on by itself once the site answers again.
        if (account && !running && status === 'offline') await sync();
        return;
      }
      if (now() - triedAt >= FULL_MS) return sync();
      const { pushCursor } = await repo.state(account.accountId);
      const { changes: made } = await changes.pull(account.accountId, pushCursor, 1, WEBSITE);
      if (made.length && status === 'idle') await sync();
    },
  };
}

export function startOnlineSync(sync: OnlineSync, onError: (err: unknown) => void) {
  void sync.resume().catch(onError);
  setInterval(() => void sync.check().catch(onError), CHECK_MS).unref();
}
