import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import { games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { playerRepo } from './players.js';
import { syncStore } from './sync.js';

const day = (d: number) => new Date(Date.UTC(2026, 10, d, 9));

async function playerWith(
  db: Db,
  handle: string,
  level: 'new' | 'standard',
  count: number,
  createdAt = day(0),
) {
  const [player] = await db
    .insert(players)
    .values({ handle, displayName: handle, origin: 'sparring', level, createdAt })
    .returning({ id: players.id });
  const rows = Array.from({ length: count }, (_, i) => ({
    playerId: player!.id,
    source: i === 0 ? ('app' as const) : ('lichess' as const),
    externalId: `${handle}-${i}`,
    pgn: '1. e4 e5 0-1',
    white: handle,
    black: 'Other',
    result: '0-1',
    playedAt: day(i + 1),
    myColor: 'white' as const,
  }));
  await db.insert(games).values(rows);
  return player!.id;
}

const marked = async (db: Db, playerId: string) =>
  (await db.select().from(games).where(eq(games.playerId, playerId)))
    .filter((g) => g.firstOnline)
    .map((g) => g.externalId)
    .sort();

describe.skipIf(!testDatabaseUrl)('syncStore.markFirstOnline', () => {
  it("marks a new player's earliest online games, up to the limit in all", () =>
    withRollback(async (db) => {
      const store = syncStore(db);
      const id = await playerWith(db, 'first.t1', 'new', 4);
      expect(await store.markFirstOnline(id, 2)).toBe(2);
      expect(await marked(db, id)).toEqual(['first.t1-1', 'first.t1-2']);
      expect(await store.markFirstOnline(id, 2)).toBe(0);
      expect(await store.markFirstOnline(id, 5)).toBe(1);
      expect(await marked(db, id)).toEqual(['first.t1-1', 'first.t1-2', 'first.t1-3']);
    }));

  it('leaves out online games played before the player joined', () =>
    withRollback(async (db) => {
      const id = await playerWith(db, 'first.t3', 'new', 5, day(3));
      expect(await syncStore(db).markFirstOnline(id, 10)).toBe(3);
      expect(await marked(db, id)).toEqual(['first.t3-2', 'first.t3-3', 'first.t3-4']);
    }));

  it('leaves other players alone', () =>
    withRollback(async (db) => {
      const id = await playerWith(db, 'first.t2', 'standard', 3);
      expect(await syncStore(db).markFirstOnline(id, 10)).toBe(0);
      expect(await marked(db, id)).toEqual([]);
    }));
});

describe.skipIf(!testDatabaseUrl)('syncStore.newestGameAt', () => {
  it('gives the newest game of one source, null when there is none', () =>
    withRollback(async (db) => {
      const store = syncStore(db);
      const id = await playerWith(db, 'newest.t1', 'standard', 3);
      expect(await store.newestGameAt(id, 'lichess', 'newest.t1')).toEqual(day(3));
      expect(await store.newestGameAt(id, 'chesscom', 'newest.t1')).toBeNull();
    }));
});

describe.skipIf(!testDatabaseUrl)('import progress', () => {
  it('counts the games of a site, and unlinking it keeps them but forgets the progress', () =>
    withRollback(async (db) => {
      const id = await playerWith(db, 'import.t1', 'standard', 4);
      const store = syncStore(db);
      const repo = playerRepo(db);
      await repo.setLichess(id, 'import.t1');
      await store.importState(id, 'lichess', 'import.t1');
      await store.saveImport(id, 'lichess', { lastGameAt: day(4), oldestGameAt: day(2) });
      expect((await repo.summary(id)).imports).toMatchObject([{ games: 3, more: true }]);
      await store.saveImport(id, 'lichess', { complete: true });
      expect((await repo.summary(id)).imports).toMatchObject([{ games: 3, more: false }]);
      expect(await store.oldestGameAt(id, 'lichess', 'import.t1')).toEqual(day(2));
      expect(await store.countGames(id, 'lichess', 'someone')).toBe(0);

      await repo.unlink(id, 'lichess');
      expect((await repo.findById(id))?.lichessUsername).toBeNull();
      expect(await repo.summary(id)).toMatchObject({ imports: [], games: { total: 4 } });
    }));

  it('starts again when the site username changed', () =>
    withRollback(async (db) => {
      const id = await playerWith(db, 'import.t2', 'standard', 1);
      const store = syncStore(db);
      await store.importState(id, 'lichess', 'first');
      await store.saveImport(id, 'lichess', { lastGameAt: day(4), complete: true });
      expect(await store.importState(id, 'lichess', 'first')).toMatchObject({ complete: true });
      expect(await store.importState(id, 'lichess', 'second')).toMatchObject({
        lastGameAt: null,
        complete: false,
      });
    }));
});
