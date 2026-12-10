import { gameRow, type ImportSource, type ImportState, type SyncStore } from '@sparring/db';
import {
  chesscomArchive,
  chesscomArchives,
  chesscomRatings,
  lichessGames,
  lichessUser,
  RateLimited,
  type Fetch,
} from '@sparring/import';
import {
  fromChesscom,
  fromLichess,
  lichessGameSchema,
  type GameRecord,
  type ScoutRatings,
} from '@sparring/shared';
import type { Logger } from 'pino';

export interface SyncDeps {
  store: SyncStore;
  fetch: Fetch;
  log: Logger;
  maxGames: number;
  enqueueAnalysis: (playerId: string) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

/** Both sites ask clients to wait out a 429 before the next request, so the job waits in place. */
export async function patiently<T>(
  deps: Pick<SyncDeps, 'log' | 'sleep'>,
  run: () => Promise<T>,
): Promise<T> {
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  for (let attempt = 0; ; attempt++) {
    try {
      return await run();
    } catch (err) {
      if (!(err instanceof RateLimited) || attempt >= 3) throw err;
      deps.log.warn({ retryAfterMs: err.retryAfterMs }, 'rate limited');
      await sleep(err.retryAfterMs);
    }
  }
}

/** How many of a new player's first online games get the detailed review. */
export const FIRST_ONLINE_GAMES = 10;

const monthOf = (archiveUrl: string) =>
  archiveUrl
    .match(/(\d{4})\/(\d{2})$/)
    ?.slice(1)
    .join('/');

async function syncChesscom(
  deps: SyncDeps,
  playerId: string,
  username: string,
  state: ImportState,
) {
  const { store } = deps;
  const archives = await patiently(deps, () => chesscomArchives(deps.fetch, username));
  const now = deps.now?.() ?? new Date();
  const currentMonth = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const done = new Set(state.doneArchives);
  const etags = { ...state.etags };
  // Games after the newest stored one always come in; the cap only limits how far back it goes.
  const newest = await store.newestGameAt(playerId, 'chesscom');
  const isNew = (r: GameRecord) => newest !== null && r.playedAt > newest;
  let added = 0;

  for (const url of [...archives].reverse()) {
    if (done.has(url)) break;
    const archive = await patiently(deps, () => chesscomArchive(deps.fetch, url, etags[url]));
    let reachedKnown = !archive.changed;
    if (archive.changed) {
      const rows = archive.games
        .map((g) => fromChesscom(g, username))
        .filter((r): r is GameRecord => r !== null)
        .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
      const fresh = rows.filter(isNew);
      const older = rows.filter((r) => !isNew(r));
      reachedKnown = older.length > 0;
      added += await store.insertGames(fresh.map((r) => gameRow(playerId, r)));
      const room = Math.max(deps.maxGames - (await store.countGames(playerId, 'chesscom')), 0);
      added += await store.insertGames(older.slice(0, room).map((r) => gameRow(playerId, r)));
      // An archive cut by the cap is read again next time rather than answered "not modified".
      if (archive.etag && older.length <= room) etags[url] = archive.etag;
      else delete etags[url];
    }
    if (monthOf(url)! < currentMonth) done.add(url);
    await store.saveImport(playerId, 'chesscom', { doneArchives: [...done], etags });
    if (reachedKnown && (await store.countGames(playerId, 'chesscom')) >= deps.maxGames) break;
  }
  return added;
}

async function syncLichess(deps: SyncDeps, playerId: string, username: string, state: ImportState) {
  const { store } = deps;
  const firstSync = state.lastGameAt === null;
  const since = state.lastGameAt ? state.lastGameAt.getTime() + 1 : undefined;
  const records: GameRecord[] = [];
  await patiently(deps, async () => {
    records.length = 0;
    const options = firstSync ? { max: deps.maxGames } : { since: since! };
    for await (const raw of lichessGames(deps.fetch, username, options)) {
      const parsed = lichessGameSchema.safeParse(raw);
      const record = parsed.success ? fromLichess(parsed.data, username) : null;
      if (record) records.push(record);
    }
  });
  const added = await store.insertGames(records.map((r) => gameRow(playerId, r)));
  const newest = records.reduce<Date | null>(
    (max, r) => (!max || r.playedAt > max ? r.playedAt : max),
    state.lastGameAt,
  );
  await store.saveImport(playerId, 'lichess', { lastGameAt: newest });
  return added;
}

const RATINGS: Record<
  ImportSource,
  (deps: SyncDeps, username: string) => Promise<ScoutRatings | null>
> = {
  chesscom: (deps, username) => chesscomRatings(deps.fetch, username),
  lichess: async (deps, username) => (await lichessUser(deps.fetch, username))?.ratings ?? null,
};

/** The site's own rating for the player, kept apart from the games: a failure leaves the last one. */
async function syncRatings(
  deps: SyncDeps,
  playerId: string,
  source: ImportSource,
  username: string,
) {
  try {
    const ratings = await patiently(deps, () => RATINGS[source](deps, username));
    if (ratings) {
      await deps.store.saveImport(playerId, source, {
        ratings,
        ratingsAt: deps.now?.() ?? new Date(),
      });
    }
  } catch (err) {
    deps.log.warn({ err, playerId, source }, 'ratings not read');
  }
}

export async function syncPlayer(deps: SyncDeps, playerId: string) {
  const player = await deps.store.player(playerId);
  if (!player) return { added: 0 };
  const sources: [ImportSource, string, typeof syncChesscom][] = [];
  if (player.chesscomUsername) sources.push(['chesscom', player.chesscomUsername, syncChesscom]);
  if (player.lichessUsername) sources.push(['lichess', player.lichessUsername, syncLichess]);
  if (sources.length === 0) return { added: 0 };

  let added = 0;
  for (const [source, username, sync] of sources) {
    const state = await deps.store.importState(playerId, source, username);
    await deps.store.saveImport(playerId, source, { status: 'running', error: null });
    try {
      added += await sync(deps, playerId, username, state);
      await syncRatings(deps, playerId, source, username);
      await deps.store.saveImport(playerId, source, { status: 'idle' });
    } catch (err) {
      deps.log.error({ err, playerId, source }, 'sync failed');
      await deps.store.saveImport(playerId, source, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  await deps.store.markFirstOnline(playerId, FIRST_ONLINE_GAMES);
  await deps.store.markSynced(playerId);
  await deps.enqueueAnalysis(playerId);
  return { added };
}
