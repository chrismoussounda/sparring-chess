import type { ImportSource, ImportState, NewGame, SyncStore } from '@sparring/db';
import {
  chesscomArchive,
  chesscomArchives,
  lichessGames,
  RateLimited,
  type Fetch,
} from '@sparring/import';
import { fromChesscom, fromLichess, lichessGameSchema, type GameRecord } from '@sparring/shared';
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

export function toRow(playerId: string, record: GameRecord): NewGame {
  return {
    playerId,
    source: record.source,
    externalId: record.externalId,
    pgn: record.pgn,
    white: record.white,
    black: record.black,
    whiteRating: record.whiteRating,
    blackRating: record.blackRating,
    result: record.result,
    timeControl: record.timeControl,
    timeClass: record.timeClass,
    playedAt: record.playedAt,
    openingEco: record.openingEco,
    openingName: record.openingName,
    myColor: record.myColor,
  };
}

/** Both sites ask clients to wait out a 429 before the next request, so the job waits in place. */
async function patiently<T>(deps: SyncDeps, run: () => Promise<T>): Promise<T> {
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
  let added = 0;

  for (const url of [...archives].reverse()) {
    if (done.has(url)) break;
    const archive = await patiently(deps, () => chesscomArchive(deps.fetch, url, etags[url]));
    if (archive.changed) {
      if (archive.etag) etags[url] = archive.etag;
      const rows = archive.games
        .map((g) => fromChesscom(g, username))
        .filter((r): r is GameRecord => r !== null)
        .sort((a, b) => b.playedAt.getTime() - a.playedAt.getTime());
      const room = deps.maxGames - (await store.countGames(playerId, 'chesscom'));
      added += await store.insertGames(
        rows.slice(0, Math.max(room, 0)).map((r) => toRow(playerId, r)),
      );
    }
    if (monthOf(url)! < currentMonth) done.add(url);
    await store.saveImport(playerId, 'chesscom', { doneArchives: [...done], etags });
    if ((await store.countGames(playerId, 'chesscom')) >= deps.maxGames) break;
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
  const added = await store.insertGames(records.map((r) => toRow(playerId, r)));
  const newest = records.reduce<Date | null>(
    (max, r) => (!max || r.playedAt > max ? r.playedAt : max),
    state.lastGameAt,
  );
  await store.saveImport(playerId, 'lichess', { lastGameAt: newest });
  return added;
}

export async function syncPlayer(deps: SyncDeps, playerId: string) {
  const player = await deps.store.player(playerId);
  if (!player) return { added: 0 };
  const sources: [ImportSource, string, typeof syncChesscom][] = [
    ['chesscom', player.chesscomUsername, syncChesscom],
  ];
  if (player.lichessUsername) sources.push(['lichess', player.lichessUsername, syncLichess]);

  let added = 0;
  for (const [source, username, sync] of sources) {
    const state = await deps.store.importState(playerId, source, username);
    await deps.store.saveImport(playerId, source, { status: 'running', error: null });
    try {
      added += await sync(deps, playerId, username, state);
      await deps.store.saveImport(playerId, source, { status: 'idle' });
    } catch (err) {
      deps.log.error({ err, playerId, source }, 'sync failed');
      await deps.store.saveImport(playerId, source, {
        status: 'failed',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  await deps.store.markSynced(playerId);
  await deps.enqueueAnalysis(playerId);
  return { added };
}
