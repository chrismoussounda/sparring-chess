import { createHash, randomBytes } from 'node:crypto';
import { and, desc, eq, getTableColumns, ne, sql, type SQL } from 'drizzle-orm';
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
import { campCards, campMoves, campPrograms, camps } from '../schema/camp.js';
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
  [campPrograms, 'player_id'],
  [campMoves, 'player_id'],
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

/** Differs as soon as one side has a table or a column the other would drop. */
export const SYNC_SCHEMA = createHash('sha256')
  .update(SYNC_TABLES.map((t) => `${t.name}(${[...t.columns].sort().join()})`).join('\n'))
  .digest('hex')
  .slice(0, 16);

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
  /** Leaves out the rows `except` sent. A page can pass `limit`: rows come with their parents. */
  pull(accountId: string, cursor: string | null, limit: number, except?: string): Promise<SyncPage>;
  push(accountId: string, device: string, changes: SyncChange[]): Promise<SyncPushResult>;
  /** On the desktop app: applies a page pulled from the website, whose word is final. */
  receive(accountId: string, changes: SyncChange[]): Promise<SyncPushResult>;
}

/** The origin of what `receive` applied: a pull `except` it leaves the website's own rows out. */
export const WEBSITE = 'website';

/** Set beside a game or a player that stands in the way of the website's, until they are merged. */
export const ASIDE = '~';

export const START_CURSOR = '0.0';

function parseCursor(cursor: string | null): [string, string] {
  const match = /^(\d+)\.(\d+)$/.exec(cursor ?? START_CURSOR);
  if (!match) throw new Error(`bad sync cursor ${cursor}`);
  return [match[1]!, match[2]!];
}

interface Position {
  xid: string;
  seq: number | string;
}

const position = ({ xid, seq }: Position) => `${xid}.${seq}`;

const newest = (start: [string, string], ...others: (Position | undefined)[]) =>
  position(
    others.reduce<Position>(
      (best, next) =>
        next &&
        (BigInt(next.xid) > BigInt(best.xid) ||
          (next.xid === best.xid && BigInt(next.seq) > BigInt(best.seq)))
          ? next
          : best,
      { xid: start[0], seq: start[1] },
    ),
  );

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

/** Each site name, and when it was linked or unlinked. */
const SITE_COLUMNS = [
  ['chesscom_username', 'chesscom_linked_at'],
  ['lichess_username', 'lichess_linked_at'],
] as const;

const ANALYSIS_COLUMNS = [
  'analysis_status',
  'analysed_at',
  'white_accuracy',
  'black_accuracy',
] as const;

/** An analysis under way belongs to the side that runs it, and never undoes one that is done. */
function syncedGame(sent: SyncRow, current: SyncRow | null): SyncRow {
  const row = { ...sent };
  if (row.analysis_status === 'running') row.analysis_status = 'pending';
  if (row.analysis_status !== 'done' && current?.analysis_status === 'done') {
    for (const column of ANALYSIS_COLUMNS) delete row[column];
  } else if (row.analysis_status === 'pending' && current?.analysis_status === 'running') {
    delete row.analysis_status;
  }
  return row;
}

/** Tables where both sides can make the same thing under two ids, and what makes it the same. */
const SAME_THING: Record<string, { columns: string[]; where?: (alias: string) => string }> = {
  mistakes: { columns: ['game_id', 'ply'] },
  endgame_mistakes: { columns: ['game_id', 'ply'] },
  coach_messages: {
    columns: ['game_id', 'ply', 'lang', 'style'],
    where: (a) => `${a}.role = 'comment'`,
  },
  repertoire_moves: { columns: ['player_id', 'color', 'position'], where: (a) => `${a}.own` },
  goals: { columns: ['player_id', 'kind'], where: (a) => `${a}.achieved_at is null` },
};

const isTrained = (row: SyncRow | null) =>
  !!(row?.card as { lastReview?: string | null } | null | undefined)?.lastReview;

/** What training changes in a row; the other columns come from the analysis. */
const TRAINING_COLUMNS: Record<string, string[]> = {
  mistake_contexts: ['status', 'times_fixed', 'card', 'next_due_at'],
  endgame_mistakes: ['status', 'times_seen', 'times_fixed', 'card', 'next_due_at'],
};

const withTraining = (table: SyncTable, row: SyncRow, trained: SyncRow): SyncRow => ({
  ...row,
  ...Object.fromEntries(TRAINING_COLUMNS[table.name]!.map((c) => [c, trained[c]])),
});

const sameAnalysis = (table: SyncTable, a: SyncRow, b: SyncRow) =>
  table.columns.every(
    (c) =>
      TRAINING_COLUMNS[table.name]!.includes(c) || JSON.stringify(a[c]) === JSON.stringify(b[c]),
  );

const ATTEMPT_SOURCE: Record<string, string> = {
  mistakes: 'mistake',
  endgame_mistakes: 'endgame',
};

/** What the player did on a mistake, held while another copy takes its place. */
interface Training {
  context: { row: SyncRow; at: string } | null;
  encounters: SyncRow[];
}

const time = (value: unknown) => (typeof value === 'string' ? Date.parse(value) : 0);

class Rejected extends Error {
  constructor(readonly reason: SyncRejection) {
    super(reason);
  }
}

/** Children first: a mistake brings its game, which brings its player. */
const PARENTS = [
  ['mistakes', 'mistake_id'],
  ['games', 'game_id'],
  ['players', 'player_id'],
] as const;

/** Keeps to the handles the site accepts: a name, then at most six characters after a dot. */
export const otherHandle = (handle: string) =>
  `${handle.split('.')[0]!}.${randomBytes(3).toString('hex')}`;

const ident = (name: string) => sql.identifier(name);
const list = (names: string[]) =>
  sql.join(
    names.map((n) => ident(n)),
    sql`, `,
  );

const sameKey = (table: SyncTable) =>
  sql.join(
    table.key.map((c) => sql`t.${ident(c)} = k.${ident(c)}`),
    sql` and `,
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

  /** A parent changed after its children comes in a later page, but they need it to be applied. */
  async function laterParents(changes: SyncChange[], after: SQL, except?: string) {
    const parents: SyncChange[] = [];
    for (const [name, column] of PARENTS) {
      const table = byName.get(name)!;
      const ids = new Set(
        [...changes, ...parents]
          .map(({ row }) => row?.[column])
          .filter((id): id is string => typeof id === 'string'),
      );
      if (!ids.size) continue;
      const keys = [...ids].map((id) => JSON.stringify({ id }));
      const entries = await db
        .select({ rowKey: syncChanges.rowKey, changedAt: syncChanges.changedAt })
        .from(syncChanges)
        .where(
          sql`${syncChanges.tableName} = ${name}
            and ${syncChanges.rowKey} = any(${sql.param(keys)}::jsonb[])
            and not ${syncChanges.deleted} and ${after}
            and (${except ?? null}::text is null
              or ${syncChanges.originDevice} is distinct from ${except ?? null})`,
        );
      const rows = await rowsFor(
        table,
        entries.map((entry) => entry.rowKey),
      );
      for (const { rowKey, changedAt } of entries) {
        const row = rows.get(keyOf(table, rowKey));
        if (row)
          parents.push({ table: name, key: rowKey, row, changedAt: changedAt.toISOString() });
      }
    }
    return parents;
  }

  return {
    async pull(accountId, cursor, limit, except) {
      const [xid, seq] = parseCursor(cursor);
      const mine = await playerIds(accountId);
      const settled = sql`(${syncChanges.xid} < pg_snapshot_xmin(pg_current_snapshot())
        or ${syncChanges.xid} = pg_current_xact_id_if_assigned())`;
      // Read first: an entry that commits after this one is then never skipped.
      const [head] = await db
        .select({ xid: sql<string>`${syncChanges.xid}::text`, seq: syncChanges.seq })
        .from(syncChanges)
        .where(settled)
        .orderBy(desc(syncChanges.xid), desc(syncChanges.seq))
        .limit(1);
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
            and ${settled}
            and (${syncChanges.playerId} = any(${sql.param(mine)}::uuid[])
              or (${syncChanges.deleted} and ${syncChanges.accountId} = ${accountId}))
            and (${except ?? null}::text is null
              or ${syncChanges.originDevice} is distinct from ${except ?? null})`,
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
      if (last) {
        const after = sql`(${syncChanges.xid}, ${syncChanges.seq}) > (${last.xid}::xid8, ${last.seq}::bigint)`;
        changes.push(...(await laterParents(changes, after, except)));
      }
      return {
        changes,
        cursor: more && last ? position(last) : newest([xid, seq], last, head),
        more,
      };
    },

    push: (accountId, device, changes) => write(accountId, device, changes, false),
    receive: (accountId, changes) => write(accountId, WEBSITE, changes, true),
  };

  async function write(
    accountId: string,
    device: string,
    changes: SyncChange[],
    trusted: boolean,
  ): Promise<SyncPushResult> {
    const rejected: SyncRejected[] = [];
    let applied = 0;
    const known = changes.filter((change) => {
      if (byName.has(change.table)) return true;
      rejected.push({ table: change.table, key: change.key, reason: 'unknown-table' });
      return false;
    });
    const order = (change: SyncChange) => byName.get(change.table)!.order;
    const upserts = known.filter((c) => c.row);
    const deletes = known.filter((c) => !c.row).sort((a, b) => order(b) - order(a));

    await db.transaction(async (tx) => {
      type Tx = Parameters<Parameters<typeof tx.transaction>[0]>[0];
      const mine = new Set(
        (
          await tx.select({ id: players.id }).from(players).where(eq(players.accountId, accountId))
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
        if (trusted && (row.analysis_status === 'done' || other.status !== 'done')) {
          await q
            .update(games)
            .set({ externalId: sql`${games.externalId} || ${ASIDE} || ${games.id}` })
            .where(eq(games.id, other.id));
          return;
        }
        if (other.status === 'done' || row.analysis_status !== 'done') {
          throw Object.assign(new Rejected('duplicate'), { existingId: other.id });
        }
        await q.delete(games).where(eq(games.id, other.id));
      };

      const takenBy = async (q: Tx, column: string, value: unknown, id: unknown) => {
        const [other] = await q.execute(sql`
            select 1 from players where ${ident(column)} = ${String(value)} and id <> ${String(id)}`);
        return !!other;
      };

      /**
       * The site names to store: those of the side that linked or unlinked last. `corrected` when
       * the row then differs from what was sent, so that the other side hears of it.
       */
      const siteNames = async (q: Tx, row: SyncRow, current: SyncRow | null) => {
        let corrected = false;
        for (const [column, linkedColumn] of SITE_COLUMNS) {
          const linkedAt = Math.min(time(row[linkedColumn]), Date.now());
          const age = linkedAt - time(current?.[linkedColumn]);
          const name = row[column] ?? null;
          const changed = name !== (current?.[column] ?? null);
          if (current && age < 0) {
            corrected ||= changed;
            delete row[column];
            delete row[linkedColumn];
            continue;
          }
          if (time(row[linkedColumn]) > linkedAt) row[linkedColumn] = new Date().toISOString();
          if (!changed) continue;
          if (trusted) {
            if (!name && age === 0) delete row[column];
            continue;
          }
          // A device links a site only as anyone can here: a name nobody else has.
          const allowed = name
            ? (age > 0 || !current?.[column]) && !(await takenBy(q, column, name, row.id))
            : age > 0;
          if (!allowed) {
            delete row[column];
            corrected = true;
            // Newer than the device's, so that it takes back the name refused here.
            row[linkedColumn] = new Date().toISOString();
          } else if (column === 'chesscom_username' && current?.verified_at) {
            row.verified_at = null;
          }
        }
        return corrected;
      };

      /** From a device, which never verifies a player. */
      const playerRow = async (q: Tx, sent: SyncRow, current: SyncRow | null) => {
        const row: SyncRow = { ...sent, account_id: accountId };
        delete row.verified_at;
        const corrected = await siteNames(q, row, current);
        const handle = row.handle;
        if (!handle || !(await takenBy(q, 'handle', handle, row.id))) return { row, corrected };
        row.handle = current?.handle ?? otherHandle(String(handle));
        return { row, corrected: true };
      };

      /** A name already used here waits after the row's own, for `settle` to sort out. */
      const websitePlayer = async (q: Tx, sent: SyncRow, current: SyncRow | null) => {
        const row: SyncRow = { ...sent, account_id: accountId };
        const corrected = await siteNames(q, row, current);
        for (const column of ['handle', 'chesscom_username']) {
          const name = row[column];
          if (name && (await takenBy(q, column, name, row.id))) {
            row[column] = `${String(name)}${ASIDE}${String(row.id)}`;
          }
        }
        return { row, corrected };
      };

      const trainingOf = async (q: Tx, mistakeId: string): Promise<Training> => {
        const [context] = await q.execute<{ row: SyncRow; at: Date | string | null }>(sql`
          select to_jsonb(c) as row, s.changed_at as at
          from mistake_contexts c
          left join sync_changes s on s.table_name = 'mistake_contexts'
            and s.row_key = jsonb_build_object('mistake_id', c.mistake_id)
          where c.mistake_id = ${mistakeId}`);
        const encounters = await q.execute<{ row: SyncRow }>(
          sql`select to_jsonb(r) as row from revenge_encounters r where mistake_id = ${mistakeId}`,
        );
        return {
          context:
            context && isTrained(context.row)
              ? { row: context.row, at: new Date(context.at ?? 0).toISOString() }
              : null,
          encounters: encounters.map(({ row }) => row),
        };
      };

      /** Written as this side's own change, so that the other side gets it too. */
      const giveTraining = async (q: Tx, mistakeId: string, { context, encounters }: Training) => {
        const as = (rows: SyncRow[]) =>
          JSON.stringify(rows.map((row) => ({ ...row, mistake_id: mistakeId })));
        if (context) {
          await q.execute(sql`select set_config('sparring.sync_at', ${context.at}, true),
            set_config('sparring.sync_device', '', true)`);
          await q.execute(sql`
            insert into mistake_contexts
            select * from jsonb_populate_recordset(null::mistake_contexts, ${as([context.row])}::jsonb)`);
        }
        await q.execute(sql`select set_config('sparring.sync_at', '', true),
          set_config('sparring.sync_device', '', true)`);
        if (encounters.length) {
          await q.execute(sql`
            insert into revenge_encounters
            select * from jsonb_populate_recordset(null::revenge_encounters, ${as(encounters)}::jsonb)`);
        }
      };

      /**
       * Of two rows for the same thing, the one changed last stays, on both sides. It takes over
       * the training of the one that goes: `row` for an endgame, `training` for a mistake.
       */
      const settleSameThing = async (
        q: Tx,
        table: SyncTable,
        row: SyncRow,
        changedAt: string,
      ): Promise<{ row: SyncRow; training: Training | null }> => {
        const same = SAME_THING[table.name];
        if (!same) return { row, training: null };
        const target = ident(table.name);
        const only = (alias: string) => (same.where ? sql.raw(` and ${same.where(alias)}`) : sql``);
        const key = sql`jsonb_build_object(${sql.join(
          table.key.map((c) => sql`${sql.raw(`'${c}'`)}, t.${ident(c)}`),
          sql`, `,
        )})`;
        const others = await q.execute<{
          key: SyncRow;
          row: SyncRow;
          at: Date | string | null;
        }>(sql`
          select ${key} as key, to_jsonb(t) as row, s.changed_at as at
          from ${target} t
          join jsonb_populate_record(null::${target}, ${JSON.stringify(row)}::jsonb) k
            on ${sql.join(
              same.columns.map((c) => sql`t.${ident(c)} = k.${ident(c)}`),
              sql` and `,
            )}
          left join sync_changes s on s.table_name = ${table.name} and s.row_key = ${key}
          where not (${sameKey(table)})${only('t')}${only('k')}`);
        const sentAt = Date.parse(changedAt);
        let settled = row;
        let training: Training | null = null;
        for (const other of others) {
          const at = other.at ? new Date(other.at).getTime() : 0;
          if (at > sentAt || (at === sentAt && !trusted)) throw new Rejected('stale');
          await q.execute(sql`select set_config('sparring.sync_at', '', true),
            set_config('sparring.sync_device', '', true)`);
          if (table.name === 'mistakes') training = await trainingOf(q, String(other.key.id));
          if (table.name === 'endgame_mistakes' && isTrained(other.row) && !isTrained(settled)) {
            settled = withTraining(table, settled, other.row);
          }
          const source = ATTEMPT_SOURCE[table.name];
          if (source) {
            await q.execute(sql`
              update puzzle_attempts set puzzle_id = ${String(row.id)}
              where source = ${source} and puzzle_id = ${String(other.key.id)}`);
          }
          // Dated now, the delete would also win over a later change of this row on another device.
          await q.execute(sql`select set_config('sparring.sync_at', ${changedAt}, true)`);
          await q.execute(sql`
            delete from ${target} t
            using jsonb_populate_record(null::${target}, ${JSON.stringify(other.key)}::jsonb) k
            where ${sameKey(table)}`);
        }
        return { row: settled, training };
      };

      const apply = async (q: Tx, change: SyncChange) => {
        const table = byName.get(change.table)!;
        const sentAt = Date.parse(change.changedAt);
        const sentKey = change.row ? pick(table, change.row) : pick(table, change.key);
        if (!sentKey || Number.isNaN(sentAt)) throw new Rejected('invalid');
        const key = await canonicalKey(q, table, sentKey);
        if (!key) throw new Rejected('invalid');
        // A device clock ahead of the server would otherwise lock the row against later edits.
        let changedAt = new Date(Math.min(sentAt, Date.now())).toISOString();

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
        let row = change.row;
        let origin = device;
        const ownChange = () => {
          origin = '';
          changedAt = new Date().toISOString();
        };
        let kept: Training | null = null;
        if (
          table.name === 'mistake_contexts' &&
          current &&
          row &&
          isTrained(row) !== isTrained(current)
        ) {
          // Training never goes away, and `giveTraining` brings it with the context of another
          // analysis: the untrained row is the one that describes this mistake.
          const same = sameAnalysis(table, row, current);
          if (same && isTrained(current)) throw new Rejected('stale');
          if (!same) {
            row = isTrained(row)
              ? withTraining(table, current, row)
              : withTraining(table, row, current);
            ownChange();
          }
        } else if (entry && entry.changedAt.getTime() >= Date.parse(changedAt)) {
          throw new Rejected('stale');
        }

        if (row) {
          if (table.name === 'players') {
            const player = await (trusted ? websitePlayer : playerRow)(q, row, current);
            row = player.row;
            if (player.corrected) ownChange();
          } else if (!(await owns(q, table, row))) {
            throw new Rejected('forbidden');
          }
          if (table.name === 'games') {
            row = syncedGame(row, current);
            await replaceDuplicateGame(q, row);
          }
          const settled = await settleSameThing(q, table, row, changedAt);
          kept = settled.training;
          if (settled.row !== row) {
            row = settled.row;
            ownChange();
          }
        }

        await q.execute(sql`select set_config('sparring.sync_at', ${changedAt}, true),
            set_config('sparring.sync_device', ${origin}, true)`);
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
          if (kept) await giveTraining(q, String(row.id), kept);
        } else {
          await q.execute(sql`
              delete from ${target} t
              using jsonb_populate_record(null::${target}, ${JSON.stringify(key)}::jsonb) k
              where ${sameKey(table)}`);
        }
      };

      /**
       * Inserts together the rows that are new here, and returns the others: one by one, the first
       * sync of a few hundred analysed games would take minutes.
       */
      const insertNew = async (q: Tx, table: SyncTable, sent: SyncChange[]) => {
        const target = ident(table.name);
        const columnsOf = (row: SyncRow) => table.columns.filter((c) => c in row);
        const columns = columnsOf(sent[0]!.row!);
        const found = await q.execute<{ at: number; row: SyncRow }>(sql`
          select (c.ord - 1)::int as at, to_jsonb(k) as row
          from jsonb_array_elements(${JSON.stringify(sent.map(({ row }) => row))}::jsonb)
            with ordinality c(row, ord),
            jsonb_populate_record(null::${target}, c.row) k
          where not exists (select 1 from ${target} t where ${sameKey(table)})`);
        const candidates = found.flatMap(({ at, row }) => {
          const change = sent[at]!;
          const key = pick(table, row);
          const sentAt = Date.parse(change.changedAt);
          if (!key || Number.isNaN(sentAt)) return [];
          if (columnsOf(change.row!).join() !== columns.join()) return [];
          const changedAt = new Date(Math.min(sentAt, Date.now())).toISOString();
          return [{ change, row, key, changedAt }];
        });
        const idsOf = (column: string) => [
          ...new Set(candidates.map(({ row }) => row[column]).filter((id) => id != null)),
        ];
        const ownersOf = async (parent: 'games' | 'mistakes', ids: unknown[]) =>
          new Map(
            ids.length
              ? (
                  await q.execute<{ id: string; owner: string }>(sql`
                    select id, player_id as owner from ${ident(parent)}
                    where id = any(${sql.param(ids)}::uuid[])`)
                ).map(({ id, owner }) => [id, owner])
              : [],
          );
        const gameOwners = await ownersOf('games', idsOf('game_id'));
        const mistakeOwners = await ownersOf('mistakes', idsOf('mistake_id'));
        const logged = new Set(
          (
            await q
              .select({ rowKey: syncChanges.rowKey })
              .from(syncChanges)
              .where(
                sql`${syncChanges.tableName} = ${table.name} and ${syncChanges.rowKey}
                  = any(${sql.param(candidates.map(({ key }) => JSON.stringify(key)))}::jsonb[])`,
              )
          ).map(({ rowKey }) => keyOf(table, rowKey)),
        );
        const fresh = candidates.filter(({ row, key }) => {
          const owners: unknown[] = [];
          if (table.owner === 'player_id') owners.push(row.player_id);
          if (row.game_id) owners.push(gameOwners.get(String(row.game_id)));
          if (row.mistake_id) owners.push(mistakeOwners.get(String(row.mistake_id)));
          return !logged.has(keyOf(table, key)) && owners.every((id) => mine.has(String(id)));
        });
        if (!fresh.length) return sent;

        await q.execute(sql`select set_config('sparring.sync_at', ${fresh[0]!.changedAt}, true),
            set_config('sparring.sync_device', ${device}, true)`);
        const rows = JSON.stringify(fresh.map(({ change }) => change.row));
        await q.execute(sql`
          insert into ${target} (${list(columns)})
          select ${list(columns)} from jsonb_populate_recordset(null::${target}, ${rows}::jsonb)`);
        const times = JSON.stringify(fresh.map(({ key, changedAt }) => ({ key, at: changedAt })));
        await q.execute(sql`
          update sync_changes s set changed_at = c.at
          from jsonb_to_recordset(${times}::jsonb) c(key jsonb, at timestamptz)
          where s.table_name = ${table.name} and s.row_key = c.key and s.changed_at <> c.at`);
        const done = new Set(fresh.map(({ change }) => change));
        return sent.filter((change) => !done.has(change));
      };

      const applyEach = async (some: SyncChange[]) => {
        for (const change of some) {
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
      };

      for (const table of SYNC_TABLES) {
        let left = upserts.filter((change) => change.table === table.name);
        if (left.length > 1 && table.name !== 'players' && table.name !== 'games') {
          const sent = left;
          try {
            left = await tx.transaction((savepoint) => insertNew(savepoint, table, sent));
            applied += sent.length - left.length;
          } catch (err) {
            // One row is refused: each is then tried alone, to say which.
            if (!rejectionFor(err)) throw err;
          }
        }
        await applyEach(left);
      }
      await applyEach(deletes);
      await tx.execute(sql`select set_config('sparring.sync_at', '', true),
          set_config('sparring.sync_device', '', true)`);
    });
    return { applied, rejected };
  }
}
