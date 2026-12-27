import { gameRow, type ImportSource, type ImportState, type SyncStore } from '@sparring/db';
import {
  chesscomArchive,
  chesscomArchives,
  chesscomRatings,
  lichessGames,
  lichessUser,
  RateLimited,
  type Fetch,
  type LichessGamesOptions,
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
  const newest = await store.newestGameAt(playerId, 'chesscom', username);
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
      const room = Math.max(
        deps.maxGames - (await store.countGames(playerId, 'chesscom', username)),
        0,
      );
      added += await store.insertGames(older.slice(0, room).map((r) => gameRow(playerId, r)));
      // An archive cut by the cap is read again next time rather than answered "not modified".
      if (archive.etag && older.length <= room) etags[url] = archive.etag;
      else delete etags[url];
    }
    if (monthOf(url)! < currentMonth) done.add(url);
    await store.saveImport(playerId, 'chesscom', { doneArchives: [...done], etags });
    if (reachedKnown && (await store.countGames(playerId, 'chesscom', username)) >= deps.maxGames)
      break;
  }
  return added;
}

const SAVE_EVERY = 50;
const HOUR_MS = 60 * 60 * 1000;
/** Lichess selects games by their start: one begun before the newest known one ended may be new. */
const LIVE_OVERLAP_MS = 6 * HOUR_MS;
const CORRESPONDENCE_OVERLAP_MS = 365 * 24 * HOUR_MS;

/** Saved as they arrive, so a download cut half-way keeps what it brought. */
async function importLichess(
  deps: SyncDeps,
  playerId: string,
  username: string,
  options: LichessGamesOptions,
  endedAfter = 0,
) {
  const found = { added: 0, read: 0, newest: null as Date | null, oldest: null as Date | null };
  let batch: GameRecord[] = [];
  const save = async () => {
    found.added += await deps.store.insertGames(batch.map((r) => gameRow(playerId, r)));
    batch = [];
  };
  await patiently(deps, async () => {
    for await (const raw of lichessGames(deps.fetch, username, options)) {
      found.read += 1;
      const parsed = lichessGameSchema.safeParse(raw);
      if (!parsed.success) continue;
      if (parsed.data.lastMoveAt <= endedAfter) continue;
      const started = new Date(parsed.data.createdAt ?? parsed.data.lastMoveAt);
      const ended = new Date(parsed.data.lastMoveAt);
      if (!found.oldest || started < found.oldest) found.oldest = started;
      if (!found.newest || ended > found.newest) found.newest = ended;
      const record = fromLichess(parsed.data, username);
      if (record) batch.push(record);
      if (batch.length >= SAVE_EVERY) await save();
    }
  });
  await save();
  return found;
}

async function syncLichess(
  deps: SyncDeps,
  playerId: string,
  username: string,
  state: ImportState,
  older: boolean,
) {
  const { store, maxGames } = deps;
  const read = (options: LichessGamesOptions, endedAfter?: number) =>
    importLichess(deps, playerId, username, options, endedAfter);
  if (!state.lastGameAt) {
    const first = await read({ max: maxGames });
    await store.saveImport(playerId, 'lichess', {
      lastGameAt: first.newest,
      oldestGameAt: first.oldest,
      complete: first.read < maxGames,
    });
    return first.added;
  }

  const last = state.lastGameAt.getTime();
  const recent = await read({ since: last - LIVE_OVERLAP_MS }, last);
  const slow = await read(
    { since: last - CORRESPONDENCE_OVERLAP_MS, perfType: 'correspondence' },
    last,
  );
  const ends = [last, recent.newest?.getTime() ?? 0, slow.newest?.getTime() ?? 0];
  await store.saveImport(playerId, 'lichess', { lastGameAt: new Date(Math.max(...ends)) });
  if (!older || state.complete) return recent.added + slow.added;

  const from = state.oldestGameAt ?? (await store.oldestGameAt(playerId, 'lichess', username));
  const past = await read({ max: maxGames, ...(from && { until: from.getTime() }) });
  await store.saveImport(playerId, 'lichess', {
    oldestGameAt: past.oldest ?? from,
    complete: past.read < maxGames,
  });
  return recent.added + slow.added + past.added;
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

/** With `older`, also brings in Lichess games from before the oldest one imported. */
export async function syncPlayer(deps: SyncDeps, playerId: string, older = false) {
  const player = await deps.store.player(playerId);
  if (!player) return { added: 0 };
  const sources: [ImportSource, string, typeof syncLichess][] = [];
  if (player.chesscomUsername) sources.push(['chesscom', player.chesscomUsername, syncChesscom]);
  if (player.lichessUsername) sources.push(['lichess', player.lichessUsername, syncLichess]);
  if (sources.length === 0) return { added: 0 };

  let added = 0;
  for (const [source, username, sync] of sources) {
    // The site before may have taken minutes: this one can have been unlinked meanwhile.
    const latest = await deps.store.player(playerId);
    const still = source === 'chesscom' ? latest?.chesscomUsername : latest?.lichessUsername;
    if (still !== username) continue;
    const state = await deps.store.importState(playerId, source, username);
    await deps.store.saveImport(playerId, source, { status: 'running', error: null });
    try {
      added += await sync(deps, playerId, username, state, older);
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
