import { desc, eq, isNotNull, sql } from 'drizzle-orm';
import type { Db } from '../client.js';
import { onlineSync, type HandleRename } from '../schema/sync.js';
import { ASIDE, otherHandle, SYNC_TABLES, UNSYNCED_PLAYER_TABLES } from './changes.js';
import { mergeDuplicateGames, mergePlayers } from './merge.js';

export type OnlineSyncState = typeof onlineSync.$inferSelect;

export interface SyncPlayer {
  handle: string;
  displayName: string;
  chesscomUsername: string | null;
  lichessUsername: string | null;
  games: number;
}

export interface OnlineSyncRepo {
  state(accountId: string): Promise<OnlineSyncState>;
  save(accountId: string, patch: Partial<Omit<OnlineSyncState, 'accountId'>>): Promise<void>;
  /** The accounts synced here, the last one first: connected or not, their players stay this app's. */
  accounts(): Promise<string[]>;
  /** Before a pass: notes the handles, for `settle` to tell which ones it changed. */
  begin(accountId: string): Promise<void>;
  /** The players of this computer that no online account has yet. */
  localPlayers(): Promise<SyncPlayer[]>;
  /** Copies the players' tables into the `before_online` schema, in place of an older copy. */
  backup(): Promise<void>;
  /** When the copy kept was made, whichever account it was made for. */
  backedUpAt(): Promise<Date | null>;
  dropBackup(): Promise<void>;
  /**
   * After a pull: merges this computer's players and games into the account's copies of them, and
   * gives the account the other local players. Their rows then go up with the next push.
   */
  settle(accountId: string): Promise<void>;
}

const BACKUP = sql.identifier('before_online');

// An account that signs in here was made on this computer; an online one is a bare id.
const LOCAL = sql`(p.account_id is null or exists (
  select 1 from accounts a where a.id = p.account_id
    and (a.password_hash is not null or a.google_sub is not null or a.lichess_id is not null)))`;

async function dropCopy(tx: Pick<Db, 'execute'>) {
  // Postgres would tell the log about each table it drops.
  await tx.execute(sql`set local client_min_messages = warning`);
  await tx.execute(sql`drop schema if exists ${BACKUP} cascade`);
}

const realName = (column: string) => sql`split_part(${sql.raw(column)}, ${ASIDE}, 1)`;

const RENAMES_KEPT = 50;

async function noteRenames(
  tx: Pick<Db, 'execute'>,
  accountId: string,
  merged: Map<string, string>,
) {
  const [state] = await tx.execute<{ handles: Record<string, string>; renames: HandleRename[] }>(
    sql`select handles, renames from online_sync where account_id = ${accountId}`,
  );
  if (!state) return;
  const rows = await tx.execute<{ id: string; handle: string }>(
    sql`select id, handle from players`,
  );
  const now = new Map(rows.map(({ id, handle }) => [id, handle]));
  const at = new Date().toISOString();
  const renames = Object.entries(state.handles).flatMap(([id, from]) => {
    const to = now.get(merged.get(id) ?? id);
    return to && to !== from ? [{ from, to, at }] : [];
  });
  const kept = JSON.stringify([...state.renames, ...renames].slice(-RENAMES_KEPT));
  await tx.execute(sql`
    update online_sync set handles = '{}', renames = ${kept}::jsonb
    where account_id = ${accountId}`);
}

export async function syncPlayers(db: Db, accountId: string | null): Promise<SyncPlayer[]> {
  return db.execute<SyncPlayer & Record<string, unknown>>(sql`
    select p.handle, p.display_name as "displayName",
      p.chesscom_username as "chesscomUsername", p.lichess_username as "lichessUsername",
      (select count(*)::int from games g where g.player_id = p.id) as games
    from players p
    where ${accountId ? sql`p.account_id = ${accountId}` : LOCAL}
    order by p.created_at`);
}

export function onlineSyncRepo(db: Db): OnlineSyncRepo {
  return {
    async state(accountId) {
      await db.insert(onlineSync).values({ accountId }).onConflictDoNothing();
      const [row] = await db.select().from(onlineSync).where(eq(onlineSync.accountId, accountId));
      return row!;
    },
    async save(accountId, patch) {
      await db.update(onlineSync).set(patch).where(eq(onlineSync.accountId, accountId));
    },
    async accounts() {
      const rows = await db
        .select({ accountId: onlineSync.accountId })
        .from(onlineSync)
        .where(isNotNull(onlineSync.syncedAt))
        .orderBy(desc(onlineSync.syncedAt));
      return rows.map((row) => row.accountId);
    },
    async begin(accountId) {
      // Kept from a pass that was cut before `settle`, a handle noted earlier is the one to compare.
      await db.execute(sql`
        update online_sync set handles =
          (select coalesce(jsonb_object_agg(id, handle), '{}') from players) || handles
        where account_id = ${accountId}`);
    },
    localPlayers: () => syncPlayers(db, null),
    async backup() {
      await db.transaction(async (tx) => {
        await dropCopy(tx);
        await tx.execute(sql`create schema ${BACKUP}`);
        for (const name of [...SYNC_TABLES.map((t) => t.name), ...UNSYNCED_PLAYER_TABLES]) {
          const table = sql.identifier(name);
          await tx.execute(sql`create table ${BACKUP}.${table} as table public.${table}`);
        }
      });
    },
    async backedUpAt() {
      const [row] = await db
        .select({ at: onlineSync.backupAt })
        .from(onlineSync)
        .where(isNotNull(onlineSync.backupAt))
        .orderBy(desc(onlineSync.backupAt))
        .limit(1);
      return row?.at ?? null;
    },
    async dropBackup() {
      await db.transaction(async (tx) => {
        await dropCopy(tx);
        await tx.update(onlineSync).set({ backupAt: null });
      });
    },
    async settle(accountId) {
      await db.transaction(async (tx) => {
        const pairs = await tx.execute<{ from: string; into: string }>(sql`
          select distinct on (p.id) p.id as "from", i.id as "into"
          from players p
          join players i on i.account_id = ${accountId} and (
            ${realName('i.chesscom_username')} = p.chesscom_username
            or (i.lichess_username = p.lichess_username
              and (p.chesscom_username is null or i.chesscom_username is null)))
          where ${LOCAL}
          order by p.id, (${realName('i.chesscom_username')} = p.chesscom_username) desc nulls last`);
        for (const { from, into } of pairs) await mergePlayers(tx, from, into);

        const aside = await tx.execute<{ id: string; handle: string }>(sql`
          select id, ${realName('handle')} as handle from players
          where account_id = ${accountId} and handle like ${`%${ASIDE}%`}`);
        for (const { id, handle } of aside) {
          await tx.execute(sql`
            update players set handle = ${otherHandle(handle)} where handle = ${handle}`);
          await tx.execute(sql`update players set handle = ${handle} where id = ${id}`);
        }
        await tx.execute(sql`
          update players p set chesscom_username = case
            when exists (select 1 from players o
              where o.chesscom_username = ${realName('p.chesscom_username')}) then null
            else ${realName('p.chesscom_username')} end
          where p.account_id = ${accountId} and p.chesscom_username like ${`%${ASIDE}%`}`);

        await mergeDuplicateGames(
          tx,
          sql`select f.id as fg, i.id as ig from games f
            join players p on p.id = f.player_id and p.account_id = ${accountId}
            join games i on i.player_id = f.player_id and i.source = f.source
              and f.external_id = i.external_id || ${ASIDE} || f.id`,
        );
        // Its copy on the website was deleted before the two could be merged.
        await tx.execute(sql`
          update games g set external_id = ${realName('g.external_id')}
          from players p
          where p.id = g.player_id and p.account_id = ${accountId}
            and g.external_id like '%' || ${ASIDE} || g.id`);

        await tx.execute(sql`update players p set account_id = ${accountId} where ${LOCAL}`);
        await noteRenames(tx, accountId, new Map(pairs.map(({ from, into }) => [from, into])));
      });
    },
  };
}
