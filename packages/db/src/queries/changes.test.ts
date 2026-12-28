import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import { analyses, games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { syncChanges } from '../schema/sync.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { accountRepo } from './accounts.js';
import {
  changesRepo,
  SYNC_TABLES,
  UNSYNCED_PLAYER_TABLES,
  type SyncChange,
  type SyncRow,
} from './changes.js';

async function account(db: Db, email: string) {
  return (await accountRepo(db).createWithPassword(email, 'hash'))!.id;
}

async function player(db: Db, handle: string, accountId: string | null) {
  const [row] = await db
    .insert(players)
    .values({ handle, displayName: handle, origin: 'sparring', accountId })
    .returning({ id: players.id });
  return row!.id;
}

const gameValues = (playerId: string, externalId: string) => ({
  playerId,
  source: 'chesscom' as const,
  externalId,
  pgn: '1. e4 1-0',
  white: 'a',
  black: 'b',
  result: '1-0',
  playedAt: new Date('2026-11-01T00:00:00Z'),
  myColor: 'white' as const,
});

async function game(db: Db, playerId: string, externalId: string) {
  const [row] = await db
    .insert(games)
    .values(gameValues(playerId, externalId))
    .returning({ id: games.id });
  await db.insert(analyses).values({
    gameId: row!.id,
    ply: 1,
    fen: 'start',
    moveUci: 'e2e4',
    multipv: [],
    classification: 'best',
    winBefore: 50,
    winAfter: 50,
    depth: 18,
  });
  return row!.id;
}

async function pullAll(db: Db, accountId: string, cursor: string | null = null) {
  const changes: SyncChange[] = [];
  let more = true;
  while (more) {
    const page = await changesRepo(db).pull(accountId, cursor, 2);
    changes.push(...page.changes);
    cursor = page.cursor;
    more = page.more;
  }
  return { changes, cursor };
}

const rowOf = async (db: Db, table: string, where: string, id: string) => {
  const result = await db.execute<{ row: SyncRow }>(
    sql`select to_jsonb(t) as row from ${sql.identifier(table)} t where ${sql.identifier(where)} = ${id}`,
  );
  return result[0]!.row;
};

const later = (ms = 60_000) => new Date(Date.now() + ms).toISOString();

describe.skipIf(!testDatabaseUrl)('changesRepo', () => {
  it('has a trigger for every synced table, with its owner and key', () =>
    withRollback(async (db) => {
      const rows = await db.execute<{ table: string; args: string }>(sql`
        select c.relname as table, encode(t.tgargs, 'escape') as args
        from pg_trigger t join pg_class c on c.oid = t.tgrelid
        where t.tgname = 'sync_track'`);
      const triggers = Object.fromEntries(
        rows.map((r) => [r.table, r.args.split('\\000').filter(Boolean)]),
      );
      expect(triggers).toEqual(
        Object.fromEntries(SYNC_TABLES.map((t) => [t.name, [t.owner, ...t.key]])),
      );
    }));

  it('syncs or leaves out every table with a player_id', () =>
    withRollback(async (db) => {
      const rows = await db.execute<{ table_name: string }>(sql`
        select table_name from information_schema.columns
        where column_name = 'player_id' and table_schema = 'public'
          and table_name <> 'sync_changes'`);
      const covered = [
        ...SYNC_TABLES.filter((t) => t.owner !== 'game_id' && t.owner !== 'mistake_id')
          .map((t) => t.name)
          .filter((name) => name !== 'players'),
        ...UNSYNCED_PLAYER_TABLES,
      ];
      expect(rows.map((r) => r.table_name).sort()).toEqual(covered.sort());
    }));

  it("pulls the account's rows in pages, then their tombstones", () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-ann@example.com');
      const bob = await account(db, 'sync-bob@example.com');
      const annPlayer = await player(db, 'sync-ann', ann);
      await player(db, 'sync-bob', bob);
      const gameId = await game(db, annPlayer, 'g1');

      const first = await pullAll(db, ann);
      const mine = first.changes.filter(
        (c) => c.key.id === annPlayer || c.key.id === gameId || c.key.game_id === gameId,
      );
      expect(mine.map((c) => c.table)).toEqual(['players', 'games', 'analyses']);
      expect(mine[1]!.row).toMatchObject({ id: gameId, external_id: 'g1', player_id: annPlayer });
      expect(first.changes.some((c) => c.row?.handle === 'sync-bob')).toBe(false);

      expect((await pullAll(db, ann, first.cursor)).changes).toEqual([]);

      await db.update(games).set({ reviewedAt: new Date() }).where(eq(games.id, gameId));
      const update = await pullAll(db, ann, first.cursor);
      expect(update.changes.map((c) => c.table)).toEqual(['games']);

      await db.delete(players).where(eq(players.id, annPlayer));
      const gone = await pullAll(db, ann, update.cursor);
      expect(gone.changes.map((c) => [c.table, c.row])).toEqual(
        expect.arrayContaining([
          ['players', null],
          ['games', null],
          ['analyses', null],
        ]),
      );
      expect((await pullAll(db, bob, update.cursor)).changes).toEqual([]);
    }));

  it('finds the entries of deleted rows by key, not by reading the whole log', () =>
    withRollback(async (db) => {
      const id = await player(db, 'sync-large', await account(db, 'sync-large@example.com'));
      await game(db, id, 'g1');
      await db.execute(sql`
        insert into sync_changes (table_name, row_key, player_id, changed_at)
        select 'games', jsonb_build_object('id', gen_random_uuid()), gen_random_uuid(), now()
        from generate_series(1, 5000)`);
      await db.execute(sql`analyze sync_changes`);
      const scans = async () => {
        const [row] = await db.execute<{ n: number }>(sql`
          select seq_scan::int as n from pg_stat_xact_user_tables where relname = 'sync_changes'`);
        return row!.n;
      };
      const before = await scans();
      await db.delete(players).where(eq(players.id, id));
      expect(await scans()).toBe(before);
    }));

  it('does not log an update that changes nothing', () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-same@example.com');
      const id = await player(db, 'sync-same', ann);
      const { cursor } = await pullAll(db, ann);
      await db.update(players).set({ handle: 'sync-same' }).where(eq(players.id, id));
      expect((await pullAll(db, ann, cursor)).changes).toEqual([]);
    }));

  it("applies a device's rows with its time and name, parents first", () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-push@example.com');
      const playerId = crypto.randomUUID();
      const gameId = crypto.randomUUID();
      const at = later(-30_000);
      const result = await changesRepo(db).push(ann, 'laptop', [
        {
          table: 'analyses',
          key: { game_id: gameId, ply: 1 },
          row: {
            game_id: gameId,
            ply: 1,
            fen: 'start',
            move_uci: 'e2e4',
            pv: [],
            multipv: [],
            classification: 'best',
            win_before: 50,
            win_after: 50,
            depth: 18,
          },
          changedAt: at,
        },
        {
          table: 'games',
          key: { id: gameId },
          row: { ...snake(gameValues(playerId, 'g2')), id: gameId, analysis_status: 'done' },
          changedAt: at,
        },
        {
          table: 'players',
          key: { id: playerId },
          row: {
            id: playerId,
            handle: 'sync-push',
            display_name: 'Push',
            origin: 'sparring',
            level: 'standard',
            language: 'en',
            coach_support: 0,
            level_up: false,
            streak_rule: 'any',
            account_id: null,
          },
          changedAt: at,
        },
      ]);
      expect(result).toEqual({ applied: 3, rejected: [] });
      expect((await rowOf(db, 'players', 'id', playerId)).account_id).toBe(ann);
      const [entry] = await db
        .select()
        .from(syncChanges)
        .where(
          sql`${syncChanges.tableName} = 'games' and ${syncChanges.rowKey} = ${JSON.stringify({ id: gameId })}::jsonb`,
        );
      expect(entry).toMatchObject({ originDevice: 'laptop', playerId, accountId: ann });
      expect(entry!.changedAt.toISOString()).toBe(at);

      const stale = await changesRepo(db).push(ann, 'phone', [
        { table: 'games', key: { id: gameId }, row: null, changedAt: later(-60_000) },
      ]);
      expect(stale.rejected).toEqual([{ table: 'games', key: { id: gameId }, reason: 'stale' }]);

      const removed = await changesRepo(db).push(ann, 'phone', [
        { table: 'games', key: { id: gameId }, row: null, changedAt: later(120_000) },
      ]);
      expect(removed.applied).toBe(1);
      expect(await db.select().from(games).where(eq(games.id, gameId))).toEqual([]);
      const [tombstone] = await db
        .select({ changedAt: syncChanges.changedAt })
        .from(syncChanges)
        .where(
          sql`${syncChanges.tableName} = 'games' and ${syncChanges.rowKey} = ${JSON.stringify({ id: gameId })}::jsonb`,
        );
      expect(tombstone!.changedAt.getTime()).toBeLessThanOrEqual(Date.now());
    }));

  it('takes many new rows at once, each with its own time and its own answer', () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-many-a@example.com');
      const bob = await account(db, 'sync-many-b@example.com');
      const mine = await player(db, 'sync-many-a', ann);
      const theirs = await player(db, 'sync-many-b', bob);
      const badge = (playerId: string, key: string, changedAt: string, earned = later()) => ({
        table: 'badges',
        key: { player_id: playerId, key },
        row: { player_id: playerId, key, earned_at: earned },
        changedAt,
      });
      const [early, late] = [later(-60_000), later(-30_000)];
      const repo = changesRepo(db);
      const first = await repo.push(ann, 'laptop', [
        badge(mine, 'a', early),
        badge(theirs, 'b', early),
        badge(mine, 'c', late),
      ]);
      expect(first.applied).toBe(2);
      expect(first.rejected).toMatchObject([{ key: { key: 'b' }, reason: 'forbidden' }]);

      const second = await repo.push(ann, 'laptop', [
        badge(mine, 'a', later(-90_000)),
        badge(mine, 'd', late),
        badge(mine, 'e', late, 'not a date'),
      ]);
      expect(second.applied).toBe(1);
      expect(second.rejected).toMatchObject([
        { key: { key: 'a' }, reason: 'stale' },
        { key: { key: 'e' }, reason: 'invalid' },
      ]);

      const log = await db
        .select()
        .from(syncChanges)
        .where(sql`${syncChanges.tableName} = 'badges' and ${syncChanges.playerId} = ${mine}`)
        .orderBy(sql`${syncChanges.rowKey}->>'key'`);
      expect(log.map((entry) => entry.changedAt.toISOString())).toEqual([early, late, late]);
      expect(new Set(log.map((entry) => entry.originDevice))).toEqual(new Set(['laptop']));
    }));

  it("refuses another account's rows and rows without their parent", () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-own-a@example.com');
      const bob = await account(db, 'sync-own-b@example.com');
      const bobPlayer = await player(db, 'sync-own-b', bob);
      const bobGame = await game(db, bobPlayer, 'g3');
      const annPlayer = await player(db, 'sync-own-a', ann);
      const bobRow = await rowOf(db, 'games', 'id', bobGame);
      const result = await changesRepo(db).push(ann, 'laptop', [
        { table: 'games', key: { id: bobGame }, row: { ...bobRow, pgn: 'x' }, changedAt: later() },
        {
          table: 'games',
          key: { id: bobGame },
          row: null,
          changedAt: later(),
        },
        {
          table: 'move_reasons',
          key: { game_id: crypto.randomUUID(), ply: 1 },
          row: { game_id: crypto.randomUUID(), ply: 1, text: 't', comment: 'c', verdict: {} },
          changedAt: later(),
        },
        {
          table: 'badges',
          key: { player_id: bobPlayer, key: 'k' },
          row: { player_id: bobPlayer, key: 'k', earned_at: later() },
          changedAt: later(),
        },
        { table: 'accounts', key: { id: ann }, row: null, changedAt: later() },
        {
          table: 'badges',
          key: { player_id: annPlayer, key: 'k' },
          row: { player_id: annPlayer, key: 'k', earned_at: 'not a date' },
          changedAt: later(),
        },
      ]);
      expect(result.applied).toBe(0);
      expect(result.rejected.map((r) => [r.table, r.reason])).toEqual([
        ['accounts', 'unknown-table'],
        ['games', 'forbidden'],
        ['move_reasons', 'missing-parent'],
        ['badges', 'forbidden'],
        ['badges', 'invalid'],
        ['games', 'forbidden'],
      ]);
      expect((await rowOf(db, 'games', 'id', bobGame)).pgn).toBe('1. e4 1-0');
    }));

  it("refuses another account's rows however their key is written or whatever they point at", () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-key-a@example.com');
      const bob = await account(db, 'sync-key-b@example.com');
      const bobPlayer = await player(db, 'sync-key-b', bob);
      const bobGame = await game(db, bobPlayer, 'g5');
      const annPlayer = await player(db, 'sync-key-a', ann);
      const unclaimed = await player(db, 'sync-key-free', null);
      const result = await changesRepo(db).push(ann, 'laptop', [
        { table: 'games', key: { id: bobGame.toUpperCase() }, row: null, changedAt: later() },
        {
          table: 'game_positions',
          key: { game_id: bobGame, ply: 999 },
          row: { game_id: bobGame, ply: 999, player_id: annPlayer },
          changedAt: later(),
        },
        {
          table: 'players',
          key: { id: unclaimed },
          row: { id: unclaimed, handle: 'taken', display_name: 'Taken', origin: 'sparring' },
          changedAt: later(),
        },
      ]);
      expect(result.rejected.map((r) => [r.table, r.reason])).toEqual([
        ['players', 'forbidden'],
        ['game_positions', 'forbidden'],
        ['games', 'forbidden'],
      ]);
      expect(await db.select().from(games).where(eq(games.id, bobGame))).toHaveLength(1);
      expect((await rowOf(db, 'players', 'id', unclaimed)).account_id).toBeNull();
    }));

  it('takes the newest link of a device to a name nobody has, and never verifies it', () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-verified@example.com');
      const id = crypto.randomUUID();
      const other = await player(db, 'sync-verified-2', null);
      await db.update(players).set({ chesscomUsername: 'taken' }).where(eq(players.id, other));
      const send = async (chesscom: string, lichess: string, linkedAt: string | null) => {
        const { applied } = await changesRepo(db).push(ann, 'laptop', [
          {
            table: 'players',
            key: { id },
            row: {
              id,
              handle: 'sync-verified',
              display_name: 'V',
              origin: 'chesscom',
              chesscom_username: chesscom,
              lichess_username: lichess,
              chesscom_linked_at: linkedAt,
              lichess_linked_at: linkedAt,
              verified_at: '2026-12-16T00:00:00.000Z',
            },
            changedAt: later(),
          },
        ]);
        expect(applied).toBe(1);
        return rowOf(db, 'players', 'id', id);
      };
      expect(await send('taken', 'mine', null)).toMatchObject({
        account_id: ann,
        chesscom_username: null,
        lichess_username: 'mine',
        verified_at: null,
      });
      const linked = { chesscom_username: 'free', lichess_username: 'other', verified_at: null };
      expect(await send('free', 'other', later())).toMatchObject(linked);
      expect(await send('old', 'mine', null)).toMatchObject(linked);
    }));

  it('brings rows forward to the devices of their new owner after a claim or a merge', () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-claim@example.com');
      const annPlayer = await player(db, 'sync-claim-a', ann);
      const guest = await player(db, 'sync-claim-guest', null);
      const gameId = await game(db, guest, 'g6');
      const { cursor } = await pullAll(db, ann);

      await accountRepo(db).claimPlayer(ann, guest);
      const claimed = await pullAll(db, ann, cursor);
      expect(claimed.changes.map((c) => c.table).sort()).toEqual(['analyses', 'games', 'players']);

      await db.update(games).set({ playerId: annPlayer }).where(eq(games.id, gameId));
      const [entry] = await db
        .select({ playerId: syncChanges.playerId })
        .from(syncChanges)
        .where(
          sql`${syncChanges.tableName} = 'analyses' and ${syncChanges.rowKey} ->> 'game_id' = ${gameId}`,
        );
      expect(entry!.playerId).toBe(annPlayer);
    }));

  it('keeps the analysed copy of a game both sides imported', () =>
    withRollback(async (db) => {
      const ann = await account(db, 'sync-dup@example.com');
      const playerId = await player(db, 'sync-dup', ann);
      const serverGame = await game(db, playerId, 'g4');
      const deviceGame = crypto.randomUUID();
      const row = { ...(await rowOf(db, 'games', 'id', serverGame)), id: deviceGame };

      const pending = await changesRepo(db).push(ann, 'laptop', [
        { table: 'games', key: { id: deviceGame }, row, changedAt: later() },
      ]);
      expect(pending.rejected).toEqual([
        { table: 'games', key: { id: deviceGame }, reason: 'duplicate', existingId: serverGame },
      ]);

      const analysed = await changesRepo(db).push(ann, 'laptop', [
        {
          table: 'games',
          key: { id: deviceGame },
          row: { ...row, analysis_status: 'done' },
          changedAt: later(),
        },
      ]);
      expect(analysed).toEqual({ applied: 1, rejected: [] });
      const left = await db
        .select({ id: games.id })
        .from(games)
        .where(eq(games.playerId, playerId));
      expect(left).toEqual([{ id: deviceGame }]);
    }));
});

function snake(values: Record<string, unknown>): SyncRow {
  return Object.fromEntries(
    Object.entries(values).map(([k, v]) => [
      k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      v instanceof Date ? v.toISOString() : v,
    ]),
  );
}
