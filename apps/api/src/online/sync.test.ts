import type { ChangesRepo, OnlineSyncRepo, OnlineSyncState, SyncPage } from '@sparring/db';
import { describe, expect, it, vi } from 'vitest';
import type { SealedFile } from '../sealedFile.js';
import type { OnlineAccount } from './connection.js';
import { onlineSync } from './sync.js';

const ACCOUNT = '7f0c8a52-4a8e-4f0e-9d8a-0d8f3f0a1b2c';
const EMPTY: SyncPage = { changes: [], cursor: '0.0', more: false };
const MADE: SyncPage = {
  changes: [{ table: 'games', key: { id: 'g1' }, row: null, changedAt: '2026-12-27T10:00:00Z' }],
  cursor: '9.9',
  more: false,
};

function setup() {
  let account: OnlineAccount | null = { token: 'token', accountId: ACCOUNT, name: 'ann' };
  const connection: SealedFile<OnlineAccount> = {
    current: () => account,
    save: async (value) => void (account = value),
    clear: async () => void (account = null),
  };
  const state: OnlineSyncState = {
    accountId: ACCOUNT,
    device: 'device',
    pullCursor: null,
    pushCursor: null,
    backupAt: null,
    acceptedAt: null,
    handles: {},
    renames: [],
    mergedAt: null,
    syncedAt: null,
  };
  const repo = {
    state: async () => ({ ...state }),
    save: async (_id, patch) => void Object.assign(state, patch),
    accounts: async () => (state.syncedAt ? [ACCOUNT] : []),
    begin: async () => {},
    backedUpAt: async () => state.backupAt,
    localPlayers: async () => [],
    backup: vi.fn(async () => {}),
    dropBackup: vi.fn(async () => void (state.backupAt = null)),
    settle: vi.fn(async () => {}),
  } satisfies OnlineSyncRepo;
  const pull = vi.fn(async () => EMPTY);
  const changes: ChangesRepo = {
    pull,
    push: async () => ({ applied: 0, rejected: [] }),
    receive: async () => ({ applied: 0, rejected: [] }),
  };
  const fetch = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
    String(url).includes('/sync/pull')
      ? Response.json(EMPTY)
      : String(url).includes('/sync/players')
        ? Response.json([])
        : Response.json({ applied: 1, rejected: [] }),
  );
  let clock = Date.parse('2026-12-27T10:00:00Z');
  const sync = onlineSync({
    connection,
    siteUrl: 'https://site.test',
    repo,
    changes,
    schema: 'v1',
    fetch,
    log: { warn: () => {} },
    now: () => clock,
  });
  return { connection, fetch, pull, repo, state, sync, wait: (ms: number) => (clock += ms) };
}

describe('onlineSync', () => {
  it('merges nothing before the player accepts, then copies the data once', async () => {
    const { fetch, repo, sync } = setup();
    await sync.resume();
    await sync.check();
    expect(sync.view().state).toBe('review');
    expect(sync.accounts()).toEqual([]);
    await sync.players();
    expect(repo.settle).not.toHaveBeenCalled();

    await sync.sync();
    expect(repo.backup).toHaveBeenCalledTimes(1);
    expect(sync.view()).toMatchObject({ state: 'idle' });
    expect(sync.accounts()).toEqual([ACCOUNT]);
    expect(fetch.mock.lastCall![1]!.headers).toMatchObject({
      Authorization: 'Bearer token',
      'x-sync-schema': 'v1',
    });
    await sync.sync();
    expect(repo.backup).toHaveBeenCalledTimes(1);
  });

  it('goes on by itself with an accepted first sync that was cut', async () => {
    const { fetch, repo, sync } = setup();
    fetch.mockRejectedValueOnce(new TypeError('fetch failed'));
    await sync.sync();
    expect(sync.view().state).toBe('offline');
    expect(sync.accounts()).toEqual([]);
    await sync.check();
    expect(sync.accounts()).toEqual([ACCOUNT]);
    expect(repo.backup).toHaveBeenCalledTimes(1);
  });

  it('tells the renames of a sync cut after the merge', async () => {
    const { fetch, pull, repo, state, sync } = setup();
    const renames = [{ from: 'bob', to: 'bobby', at: '2026-12-27T10:00:00Z' }];
    repo.settle.mockImplementationOnce(async () => void (state.renames = renames));
    pull.mockResolvedValueOnce(MADE);
    fetch.mockResolvedValueOnce(Response.json(EMPTY)).mockRejectedValueOnce(new TypeError('cut'));
    await sync.sync();
    expect(sync.view()).toMatchObject({ state: 'offline', renames });
  });

  it('syncs when something changed here, else every five minutes', async () => {
    const { fetch, pull, sync, wait } = setup();
    await sync.sync();
    fetch.mockClear();
    await sync.check();
    expect(fetch).not.toHaveBeenCalled();
    pull.mockResolvedValueOnce(MADE).mockResolvedValueOnce(MADE);
    await sync.check();
    expect(fetch).toHaveBeenCalledTimes(2);
    fetch.mockClear();
    wait(5 * 60_000);
    await sync.check();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('waits when the versions differ and forgets an account the website disconnected', async () => {
    const { connection, fetch, state, sync } = setup();
    await sync.sync();
    fetch.mockResolvedValueOnce(new Response(null, { status: 409 }));
    await sync.sync();
    expect(sync.view().state).toBe('version');
    expect(sync.accounts()).toEqual([ACCOUNT]);
    fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await sync.sync();
    expect(connection.current()).toBeNull();
    expect(sync.ready()).toBe(false);
    expect(sync.accounts()).toEqual([ACCOUNT]);
    expect(state).toMatchObject({ mergedAt: null, acceptedAt: null });
  });

  it('keeps the first copy when connected again, and drops it after thirty days', async () => {
    const { connection, repo, sync, wait } = setup();
    await sync.sync();
    await sync.disconnect();
    await connection.save({ token: 'again', accountId: ACCOUNT, name: 'ann' });
    await sync.resume();
    expect(sync.view().state).toBe('review');
    await sync.sync();
    expect(repo.backup).toHaveBeenCalledTimes(1);
    await sync.disconnect();
    wait(31 * 86_400_000);
    await sync.resume();
    expect(repo.dropBackup).toHaveBeenCalledTimes(1);
  });

  it('stops a sync that runs when the account is disconnected', async () => {
    const { connection, fetch, state, sync } = setup();
    fetch.mockImplementationOnce(
      (_url, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () => reject(init!.signal!.reason as Error)),
        ),
    );
    const cut = sync.sync();
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    await sync.disconnect();
    await cut;
    expect(state).toMatchObject({ mergedAt: null, acceptedAt: null });
    await connection.save({ token: 'other', accountId: ACCOUNT, name: 'bob' });
    await sync.sync();
    expect(sync.ready()).toBe(true);
  });
});
