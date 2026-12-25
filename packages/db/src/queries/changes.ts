import { and, eq, getTableColumns, ne, sql, type SQL } from 'drizzle-orm';
import { toSnakeCase } from 'drizzle-orm/casing';
import { getTableConfig, type PgColumn, type PgTable } from 'drizzle-orm/pg-core';
import type { Db } from '../client.js';
import { adaptiveLevels } from '../schema/adaptive.js';
import { endgameLessons, endgameMistakes } from '../schema/endgames.js';
import {
  analyses,
  coachMessages,
  gamePositions,
  games,
  mistakeContexts,
  mistakes,
  moveReasons,
  openingFixes,
  opportunities,
  puzzleAttempts,
  repertoireMoves,
  repertoireRemoved,
  revengeEncounters,
  thinkingRuns,
} from '../schema/games.js';
import { goals } from '../schema/goals.js';
import { guidedQuestions } from '../schema/guide.js';
import { lessonPositions, lessonProgress } from '../schema/lessons.js';
import { placements } from '../schema/placements.js';
import { playerProfiles, players } from '../schema/players.js';
import { lichessPuzzleReviews, puzzleRatings } from '../schema/puzzles.js';
import { badges, playerSkills, playRatings } from '../schema/skills.js';
import { campCards, camps } from '../schema/camp.js';
import { syncChanges } from '../schema/sync.js';
import { botGames, dailyPlans, trainingDays } from '../schema/training.js';
import { visionScores } from '../schema/vision.js';

type Owner = 'id' | 'player_id' | 'game_id' | 'mistake_id';

// Parents before children: pushes apply in this order and deletes in the reverse one. Must match the
// sync_track triggers (migration 0055 and the tables added after it; a test compares them).
const SYNCED: [PgTable, Owner][] = [
  [players, 'id'],
  [games, 'player_id'],
  [gamePositions, 'player_id'],
  [analyses, 'game_id'],
  [moveReasons, 'game_id'],
  [mistakes, 'player_id'],
  [mistakeContexts, 'mistake_id'],
  [coachMessages, 'player_id'],
  [puzzleAttempts, 'player_id'],
  [opportunities, 'player_id'],
  [revengeEncounters, 'player_id'],
  [thinkingRuns, 'player_id'],
  [repertoireMoves, 'player_id'],
  [openingFixes, 'player_id'],
  [repertoireRemoved, 'player_id'],
  [playerProfiles, 'player_id'],
  [playerSkills, 'player_id'],
  [badges, 'player_id'],
  [playRatings, 'player_id'],
  [puzzleRatings, 'player_id'],
  [lichessPuzzleReviews, 'player_id'],
  [adaptiveLevels, 'player_id'],
  [goals, 'player_id'],
  [guidedQuestions, 'player_id'],
  [lessonProgress, 'player_id'],
  [lessonPositions, 'player_id'],
  [placements, 'player_id'],
  [endgameMistakes, 'player_id'],
  [endgameLessons, 'player_id'],
  [botGames, 'player_id'],
  [dailyPlans, 'player_id'],
  [trainingDays, 'player_id'],
  [visionScores, 'player_id'],
  [campCards, 'player_id'],
  [camps, 'player_id'],
];

/**
 * Player data that stays on the side that made it: import bookkeeping, the web outbox's receipts,
 * and encounters that point at the shared `pitfalls`, whose ids differ between databases.
 */
export const UNSYNCED_PLAYER_TABLES = [
  'imports',
  'learn_syncs',
  'pitfall_encounters',
  'device_tokens',
  'verification_codes',
] as const;

export interface SyncTable {
  name: string;
  owner: Owner;
  key: string[];
  columns: string[];
  order: number;
}

const columnName = (column: PgColumn) =>
  column.keyAsName ? toSnakeCase(column.name) : column.name;

export const SYNC_TABLES: SyncTable[] = SYNCED.map(([table, owner], order) => {
  const config = getTableConfig(table);
  const columns = Object.values(getTableColumns(table));
  const key = config.primaryKeys[0]?.columns ?? columns.filter((c) => c.primary);
  return {
    name: config.name,
    owner,
    key: key.map(columnName),
    columns: columns.map(columnName),
    order,
  };
});

const byName = new Map(SYNC_TABLES.map((t) => [t.name, t]));

export type SyncRow = Record<string, unknown>;

export interface SyncChange {
  table: string;
  key: SyncRow;
  /** Null for a deleted row. */
  row: SyncRow | null;
  changedAt: string;
}

export interface SyncPage {
  changes: SyncChange[];
  cursor: string;
  more: boolean;
}

export type SyncRejection =
  'unknown-table' | 'invalid' | 'forbidden' | 'stale' | 'missing-parent' | 'conflict' | 'duplicate';

export interface SyncRejected {
  table: string;
  key: SyncRow;
  reason: SyncRejection;
  /** For a `duplicate` game: the server's copy of it, which the device should keep instead. */
  existingId?: string;
}

export interface SyncPushResult {
  applied: number;
  rejected: SyncRejected[];
}

export interface ChangesRepo {
  pull(accountId: string, cursor: string | null, limit: number): Promise<SyncPage>;
  push(accountId: string, device: string, changes: SyncChange[]): Promise<SyncPushResult>;
}

export const START_CURSOR = '0.0';

function parseCursor(cursor: string | null): [string, string] {
  const match = /^(\d+)\.(\d+)$/.exec(cursor ?? START_CURSOR);
  if (!match) throw new Error(`bad sync cursor ${cursor}`);
  return [match[1]!, match[2]!];
}

const keyOf = (table: SyncTable, row: SyncRow) =>
  JSON.stringify(table.key.map((column) => row[column] ?? null));

const pick = (table: SyncTable, row: SyncRow): SyncRow | null => {
  const key: SyncRow = {};
  for (const column of table.key) {
    if (row[column] === undefined || row[column] === null) return null;
    key[column] = row[column];
  }
  return key;
};

const errorCode = (err: unknown): string | undefined => {
  if (!err || typeof err !== 'object') return undefined;
  const code = (err as { code?: unknown }).code;
  return typeof code === 'string' ? code : errorCode((err as { cause?: unknown }).cause);
};

function rejectionFor(err: unknown): SyncRejection | null {
  const code = errorCode(err);
  if (code === '23505') return 'conflict';
  if (code === '23503') return 'missing-parent';
  if (code?.startsWith('22') || code === '23502' || code === '23514') return 'invalid';
  return null;
}

// Set only by the verified claim and the Lichess sign-in, never by a device.
const SERVER_PLAYER_COLUMNS = new Set(['verified_at', 'chesscom_username', 'lichess_username']);

class Rejected extends Error {
  constructor(readonly reason: SyncRejection) {
    super(reason);
  }
}

const ident = (name: string) => sql.identifier(name);
const list = (names: string[]) =>
  sql.join(
    names.map((n) => ident(n)),
    sql`, `,
  );

export function changesRepo(db: Db): ChangesRepo {
  const playerIds = async (accountId: string) =>
    (await db.select({ id: players.id }).from(players).where(eq(players.accountId, accountId))).map(
      (p) => p.id,
    );

  async function rowsFor(table: SyncTable, keys: SyncRow[]) {
    const result = await db.execute<{ row: SyncRow }>(sql`
      select to_jsonb(t) as row
      from ${ident(table.name)} t
      join jsonb_populate_recordset(null::${ident(table.name)}, ${JSON.stringify(keys)}::jsonb) k
      using (${list(table.key)})`);
    return new Map(result.map(({ row }) => [keyOf(table, row), row]));
  }

  return {
    async pull(accountId, cursor, limit) {
      const [xid, seq] = parseCursor(cursor);
      const mine = await playerIds(accountId);
      // A pull never writes, so its own transaction id only shows up in tests that write first.
      const entries = await db
        .select({
          tableName: syncChanges.tableName,
          rowKey: syncChanges.rowKey,
          deleted: syncChanges.deleted,
          changedAt: syncChanges.changedAt,
          xid: sql<string>`${syncChanges.xid}::text`,
          seq: syncChanges.seq,
        })
        .from(syncChanges)
        .where(
          sql`(${syncChanges.xid}, ${syncChanges.seq}) > (${xid}::xid8, ${seq}::bigint)
            and (${syncChanges.xid} < pg_snapshot_xmin(pg_current_snapshot())
              or ${syncChanges.xid} = pg_current_xact_id_if_assigned())
            and (${syncChanges.playerId} = any(${sql.param(mine)}::uuid[])
              or (${syncChanges.deleted} and ${syncChanges.accountId} = ${accountId}))`,
        )
        .orderBy(syncChanges.xid, syncChanges.seq)
        .limit(limit + 1);
      const more = entries.length > limit;
      const page = entries.slice(0, limit);

      const live = new Map<string, SyncRow[]>();
      for (const entry of page) {
        if (entry.deleted || !byName.has(entry.tableName)) continue;
        live.set(entry.tableName, [...(live.get(entry.tableName) ?? []), entry.rowKey]);
      }
      const rows = new Map<string, Map<string, SyncRow>>();
      for (const [name, keys] of live) rows.set(name, await rowsFor(byName.get(name)!, keys));

      const changes: SyncChange[] = [];
      for (const entry of page) {
        const table = byName.get(entry.tableName);
        if (!table) continue;
        const changedAt = entry.changedAt.toISOString();
        if (entry.deleted) {
          changes.push({ table: table.name, key: entry.rowKey, row: null, changedAt });
          continue;
        }
        // Gone since the entry was read: its tombstone comes in a later page.
        const row = rows.get(table.name)?.get(keyOf(table, entry.rowKey));
        if (row) changes.push({ table: table.name, key: entry.rowKey, row, changedAt });
      }
      const last = page.at(-1);
      return {
        changes,
        cursor: last ? `${last.xid}.${last.seq}` : `${xid}.${seq}`,
        more,
      };
    },

    async push(accountId, device, changes) {
      const rejected: SyncRejected[] = [];
      let applied = 0;
      const known = changes.filter((change) => {
        if (byName.has(change.table)) return true;
        rejected.push({ table: change.table, key: change.key, reason: 'unknown-table' });
        return false;
      });
      const order = (change: SyncChange) => byName.get(change.table)!.order;
      const upserts = known.filter((c) => c.row).sort((a, b) => order(a) - order(b));
      const deletes = known.filter((c) => !c.row).sort((a, b) => order(b) - order(a));

      await db.transaction(async (tx) => {
        type Tx = Parameters<Parameters<typeof tx.transaction>[0]>[0];
        const mine = new Set(
          (
            await tx
              .select({ id: players.id })
              .from(players)
              .where(eq(players.accountId, accountId))
          ).map((p) => p.id),
        );

        const gameOwner = async (q: Tx, id: string) => {
          const [game] = await q
            .select({ playerId: games.playerId })
            .from(games)
            .where(eq(games.id, id));
          if (!game) throw new Rejected('missing-parent');
          return game.playerId;
        };
        const mistakeOwner = async (q: Tx, id: string) => {
          const [mistake] = await q
            .select({ playerId: mistakes.playerId })
            .from(mistakes)
            .where(eq(mistakes.id, id));
          if (!mistake) throw new Rejected('missing-parent');
          return mistake.playerId;
        };

        // The owner column and every game or mistake the row points at must be the account's.
        const owns = async (q: Tx, table: SyncTable, row: SyncRow): Promise<boolean> => {
          if (table.name === 'players') return mine.has(String(row.id));
          const owners: unknown[] = [];
          if (table.owner !== 'game_id' && table.owner !== 'mistake_id') {
            owners.push(row[table.owner]);
          }
          if (typeof row.game_id === 'string') owners.push(await gameOwner(q, row.game_id));
          if (typeof row.mistake_id === 'string') {
            owners.push(await mistakeOwner(q, row.mistake_id));
          }
          return owners.length > 0 && owners.every((id) => typeof id === 'string' && mine.has(id));
        };

        // The key as the triggers store it, whatever text form the device sent (case, numbers as strings).
        const canonicalKey = async (q: Tx, table: SyncTable, row: SyncRow) => {
          const [canonical] = await q.execute<{ row: SyncRow }>(sql`
            select to_jsonb(k) as row
            from jsonb_populate_record(null::${ident(table.name)}, ${JSON.stringify(row)}::jsonb) k`);
          return canonical ? pick(table, canonical.row) : null;
        };

        const existingRow = async (q: Tx, table: SyncTable, key: SyncRow) => {
          const [found] = await q.execute<{ row: SyncRow }>(sql`
            select to_jsonb(t) as row
            from ${ident(table.name)} t
            join jsonb_populate_record(null::${ident(table.name)}, ${JSON.stringify(key)}::jsonb) k
            using (${list(table.key)})`);
          return found?.row ?? null;
        };

        // The device's copy of a game the server already has under another id: the analysed copy wins.
        const replaceDuplicateGame = async (q: Tx, row: SyncRow) => {
          const [other] = await q
            .select({ id: games.id, status: games.analysisStatus })
            .from(games)
            .where(
              and(
                eq(games.playerId, String(row.player_id)),
                eq(games.source, String(row.source) as 'app'),
                eq(games.externalId, String(row.external_id)),
                ne(games.id, String(row.id)),
              ),
            );
          if (!other) return;
          if (other.status === 'done' || row.analysis_status !== 'done') {
            throw Object.assign(new Rejected('duplicate'), { existingId: other.id });
          }
          await q.delete(games).where(eq(games.id, other.id));
        };

        const apply = async (q: Tx, change: SyncChange) => {
          const table = byName.get(change.table)!;
          const sentAt = Date.parse(change.changedAt);
          const sentKey = change.row ? pick(table, change.row) : pick(table, change.key);
          if (!sentKey || Number.isNaN(sentAt)) throw new Rejected('invalid');
          const key = await canonicalKey(q, table, sentKey);
          if (!key) throw new Rejected('invalid');
          // A device clock ahead of the server would otherwise lock the row against later edits.
          const changedAt = new Date(Math.min(sentAt, Date.now())).toISOString();

          const [entry] = await q
            .select({ playerId: syncChanges.playerId, changedAt: syncChanges.changedAt })
            .from(syncChanges)
            .where(
              and(
                eq(syncChanges.tableName, table.name),
                sql`${syncChanges.rowKey} = ${JSON.stringify(key)}::jsonb`,
              ),
            );
          if (entry && !mine.has(entry.playerId)) throw new Rejected('forbidden');
          const current = await existingRow(q, table, key);
          if (current && !(await owns(q, table, current))) throw new Rejected('forbidden');
          if (entry && entry.changedAt.getTime() >= Date.parse(changedAt)) {
            throw new Rejected('stale');
          }

          let row = change.row;
          if (row) {
            if (table.name === 'players') {
              const kept = Object.entries(row).filter(([c]) => !SERVER_PLAYER_COLUMNS.has(c));
              row = { ...Object.fromEntries(kept), account_id: accountId };
            } else if (!(await owns(q, table, row))) {
              throw new Rejected('forbidden');
            }
            if (table.name === 'games') await replaceDuplicateGame(q, row);
          }

          await q.execute(sql`select set_config('sparring.sync_at', ${changedAt}, true),
            set_config('sparring.sync_device', ${device}, true)`);
          const target = ident(table.name);
          if (row) {
            // Only the columns the device sent: defaults fill the rest, as for a device a version behind.
            const sent = table.columns.filter((c) => c in row!);
            const rest = sent.filter((c) => !table.key.includes(c));
            const onConflict: SQL = rest.length
              ? sql`do update set ${sql.join(
                  rest.map((c) => sql`${ident(c)} = excluded.${ident(c)}`),
                  sql`, `,
                )}`
              : sql`do nothing`;
            await q.execute(sql`
              insert into ${target} (${list(sent)})
              select ${list(sent)} from jsonb_populate_record(null::${target}, ${JSON.stringify(row)}::jsonb)
              on conflict (${list(table.key)}) ${onConflict}`);
            if (table.name === 'players') mine.add(String(row.id));
          } else {
            await q.execute(sql`
              delete from ${target} t
              using jsonb_populate_record(null::${target}, ${JSON.stringify(key)}::jsonb) k
              where ${sql.join(
                table.key.map((c) => sql`t.${ident(c)} = k.${ident(c)}`),
                sql` and `,
              )}`);
          }
        };

        for (const change of [...upserts, ...deletes]) {
          try {
            await tx.transaction((savepoint) => apply(savepoint, change));
            applied += 1;
          } catch (err) {
            const reason = err instanceof Rejected ? err.reason : rejectionFor(err);
            if (!reason) throw err;
            const existingId = (err as { existingId?: string }).existingId;
            rejected.push({
              table: change.table,
              key: change.key,
              reason,
              ...(existingId ? { existingId } : {}),
            });
          }
        }
        await tx.execute(sql`select set_config('sparring.sync_at', '', true),
          set_config('sparring.sync_device', '', true)`);
      });
      return { applied, rejected };
    },
  };
}
