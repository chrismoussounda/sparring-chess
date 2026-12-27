import {
  START_CURSOR,
  SYNC_TABLES,
  WEBSITE,
  type ChangesRepo,
  type SyncChange,
  type SyncRejected,
} from './queries/changes.js';
import type { OnlineSyncRepo } from './queries/onlineSync.js';

/** The website's side, reached over HTTP. */
export interface SyncRemote {
  pull(since: string | null, device: string): ReturnType<ChangesRepo['pull']>;
  push(device: string, changes: SyncChange[]): ReturnType<ChangesRepo['push']>;
}

export interface SyncPassDeps {
  accountId: string;
  local: OnlineSyncRepo;
  changes: ChangesRepo;
  remote: SyncRemote;
  onProgress?: (rows: number) => void;
  onRejected?: (rejected: SyncRejected[]) => void;
  /** At most what the website takes in one push. */
  pushMax?: number;
}

const TABLE_ORDER = new Map(SYNC_TABLES.map((table) => [table.name, table.order]));

const PUSH_ROWS = 300;
const PUSH_MAX = 500;

/** What another row of the same pass may still make room for, or bring. */
const LATER = new Set(['missing-parent', 'conflict']);

const id = (change: { table: string; key: unknown }) =>
  `${change.table}${JSON.stringify(change.key)}`;

type Send = (changes: SyncChange[]) => ReturnType<ChangesRepo['push']>;

/**
 * Sends pages and moves the cursor on with them. A change that has to wait keeps the cursor before
 * it, so that a pass cut short sends it again: applying a change twice does nothing.
 */
function sender(send: Send, save: (cursor: string) => Promise<void>, deps: SyncPassDeps) {
  const waiting = new Map<string, SyncChange>();
  let latest: string | null = null;
  const apply = async (changes: SyncChange[], last: boolean) => {
    const { rejected } = await send(changes);
    const byId = new Map(changes.map((change) => [id(change), change]));
    const refused: SyncRejected[] = [];
    for (const rejection of rejected) {
      if (rejection.reason === 'stale') continue;
      const change = byId.get(id(rejection));
      if (!last && change && LATER.has(rejection.reason)) waiting.set(id(change), change);
      else refused.push(rejection);
    }
    if (refused.length) deps.onRejected?.(refused);
  };
  return {
    async page(changes: SyncChange[], cursor: string) {
      if (changes.length) await apply(changes, false);
      deps.onProgress?.(changes.length);
      latest = cursor;
      if (!waiting.size) await save(cursor);
    },
    async finish(max: number) {
      const left = [...waiting.values()];
      for (let i = 0; i < left.length; i += max) await apply(left.slice(i, i + max), true);
      if (latest) await save(latest);
    },
  };
}

/**
 * One sync of the desktop app with its account on the website: takes the website's changes, merges
 * what both sides made, then sends the rest up.
 */
export async function syncPass(deps: SyncPassDeps): Promise<void> {
  const { accountId, local, changes, remote, pushMax = PUSH_MAX } = deps;
  const { device, ...cursors } = await local.state(accountId);

  await local.begin(accountId);
  const down = sender(
    (page) => changes.receive(accountId, page),
    (pullCursor) => local.save(accountId, { pullCursor }),
    deps,
  );
  let cursor = cursors.pullCursor;
  for (let more = true; more;) {
    const page = await remote.pull(cursor, device);
    ({ cursor, more } = page);
    await down.page(page.changes, page.cursor);
  }
  await down.finish(pushMax);

  await local.settle(accountId);

  const up = sender(
    (page) => remote.push(device, page),
    (pushCursor) => local.save(accountId, { pushCursor }),
    deps,
  );
  cursor = cursors.pushCursor;
  for (let more = true; more;) {
    const page = await changes.pull(accountId, cursor, Math.min(PUSH_ROWS, pushMax), WEBSITE);
    // Cut into several pushes, a page must still send parents before their children.
    const rows = page.changes.sort((a, b) => TABLE_ORDER.get(a.table)! - TABLE_ORDER.get(b.table)!);
    while (rows.length > pushMax) await up.page(rows.splice(0, pushMax), cursor ?? START_CURSOR);
    await up.page(rows, page.cursor);
    ({ cursor, more } = page);
  }
  await up.finish(pushMax);

  const now = new Date();
  await local.save(accountId, {
    syncedAt: now,
    ...(!cursors.mergedAt && { mergedAt: now }),
  });
}
