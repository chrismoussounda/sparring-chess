import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDb, type Db } from './client.js';
import { accountRepo } from './queries/accounts.js';
import { changesRepo, type SyncRejected } from './queries/changes.js';
import { onlineSyncRepo } from './queries/onlineSync.js';
import { playerRepo } from './queries/players.js';
import { campMoves, campPrograms } from './schema/camp.js';
import { endgameMistakes } from './schema/endgames.js';
import {
  gamePositions,
  games,
  mistakeContexts,
  mistakes,
  puzzleAttempts,
  revengeEncounters,
} from './schema/games.js';
import { goals } from './schema/goals.js';
import { players } from './schema/players.js';
import { badges } from './schema/skills.js';
import { syncPass } from './syncPass.js';
import { applyMigrations, testDatabaseUrl } from './testing/rollback.js';

const NAMES = ['sparring_sync_site', 'sparring_sync_app'] as const;

function urlOf(name: string) {
  const url = new URL(testDatabaseUrl!);
  url.pathname = `/${name}`;
  return url.toString();
}

const mistake = (playerId: string, gameId: string) => ({
  playerId,
  gameId,
  ply: 3,
  fen: 'start',
  played: 'e2e4',
  best: 'd2d4',
  bestLine: ['d2d4'],
  classification: 'blunder',
  drop: 30,
  phase: 'opening' as const,
});

const endgame = (playerId: string, gameId: string) => ({
  playerId,
  gameId,
  ply: 9,
  fen: 'end',
  played: 'e1e2',
  best: 'e1d1',
  before: 'win' as const,
  after: 'draw' as const,
  pieces: 4,
});

const context = {
  openingMoves: [],
  whitePawns: '0',
  blackPawns: '0',
  materialSig: 'KQK',
  phase: 'opening',
  familyId: 'f1',
};

// Each pass may wait for the transactions of the other test files.
describe.skipIf(!testDatabaseUrl)('syncPass', { timeout: 30_000 }, () => {
  let site: ReturnType<typeof createDb>;
  let app: ReturnType<typeof createDb>;
  let accountId: string;

  beforeAll(async () => {
    const admin = createDb(testDatabaseUrl!, { max: 1 });
    for (const name of NAMES) {
      await admin.db.execute(sql`drop database if exists ${sql.identifier(name)} with (force)`);
      await admin.db.execute(sql`create database ${sql.identifier(name)}`);
    }
    await admin.close();
    [site, app] = NAMES.map((name) => createDb(urlOf(name), { max: 1 })) as [
      typeof site,
      typeof app,
    ];
    await Promise.all([applyMigrations(site.db), applyMigrations(app.db)]);
  }, 120_000);

  afterAll(async () => {
    await Promise.all([site.close(), app.close()]);
    const admin = createDb(testDatabaseUrl!, { max: 1 });
    for (const name of NAMES) {
      await admin.db.execute(sql`drop database if exists ${sql.identifier(name)} with (force)`);
    }
    await admin.close();
  });

  beforeEach(async () => {
    for (const { db } of [site, app]) {
      await db.execute(sql`truncate accounts, players, sync_changes cascade`);
    }
    accountId = (await accountRepo(site.db).createWithPassword('ann@example.com', 'hash'))!.id;
    await accountRepo(app.db).ensure(accountId);
  });

  /** A pull leaves out what is newer than any open transaction, those of other test files too. */
  const settled = (db: Db) =>
    vi.waitFor(
      async () => {
        const [row] = await db.execute<{ open: boolean }>(sql`
          select coalesce(max(xid) >= pg_snapshot_xmin(pg_current_snapshot()), false) as open
          from (select xid from sync_changes order by xid desc limit 1) last`);
        expect(row!.open).toBe(false);
      },
      { timeout: 10_000, interval: 20 },
    );

  /** Two changes in the same millisecond have no order. */
  const nextMoment = () => new Promise((resolve) => setTimeout(resolve, 5));

  const rejections: SyncRejected[] = [];
  const pass = async ({ pageRows = 500, failAfter = Infinity, pushMax = 500 } = {}) => {
    const onSite = changesRepo(site.db);
    let calls = 0;
    const online = <T>(answer: () => Promise<T>) => {
      calls += 1;
      if (calls > failAfter) throw new Error('offline');
      return answer();
    };
    rejections.length = 0;
    await Promise.all([settled(site.db), settled(app.db)]);
    const local = onlineSyncRepo(app.db);
    await syncPass({
      accountId,
      local: {
        ...local,
        async settle(id) {
          await local.settle(id);
          await settled(app.db);
        },
      },
      changes: changesRepo(app.db),
      remote: {
        pull: async (since, device) =>
          online(() => onSite.pull(accountId, since, pageRows, device)),
        push: async (device, changes) => online(() => onSite.push(accountId, device, changes)),
      },
      pushMax,
      onRejected: (rejected) => rejections.push(...rejected),
    });
  };

  const addPlayer = async (
    db: Db,
    handle: string,
    more: Partial<typeof players.$inferInsert> = {},
  ) =>
    (
      await db
        .insert(players)
        .values({ handle, displayName: handle, origin: 'sparring', ...more })
        .returning({ id: players.id })
    )[0]!.id;

  const addGame = async (db: Db, playerId: string, externalId: string, status = 'done') =>
    (
      await db
        .insert(games)
        .values({
          playerId,
          source: 'chesscom',
          externalId,
          pgn: '1. e4 1-0',
          white: 'a',
          black: 'b',
          result: '1-0',
          playedAt: new Date('2026-11-01T00:00:00Z'),
          myColor: 'white',
          analysisStatus: status as 'done',
        })
        .returning({ id: games.id })
    )[0]!.id;

  const all = async (db: Db, table: string) =>
    (
      await db.execute<{ row: Record<string, unknown> }>(
        sql`select to_jsonb(t) - 'updated_at' as row from ${sql.identifier(table)} t order by 1`,
      )
    ).map(({ row }) => row);

  const expectSame = async (...tables: string[]) => {
    for (const table of tables) expect(await all(app.db, table)).toEqual(await all(site.db, table));
  };

  it('brings a full account down to an empty app, then sends nothing back', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId, chesscomUsername: 'ann' });
    for (let i = 0; i < 5; i += 1) await addGame(site.db, ann, `g${i}`);
    await site.db.update(players).set({ coachSupport: 2 }).where(eq(players.id, ann));
    await pass({ pageRows: 2 });
    expect(rejections).toEqual([]);
    expect(await all(app.db, 'games')).toHaveLength(5);
    await expectSame('players', 'games');

    const { pushCursor } = await onlineSyncRepo(app.db).state(accountId);
    expect((await changesRepo(app.db).pull(accountId, pushCursor, 10)).changes).toEqual([]);
  });

  it('sends the players of this computer up, a parent changed last included', async () => {
    const bob = await addPlayer(app.db, 'bob', { chesscomUsername: 'bob' });
    for (let i = 0; i < 4; i += 1) {
      const game = await addGame(app.db, bob, `g${i}`);
      await app.db.insert(mistakes).values(mistake(bob, game));
    }
    await app.db.update(games).set({ reviewedAt: new Date() });
    await app.db.update(players).set({ coachSupport: 1 });
    await pass({ pushMax: 3 });
    expect(rejections).toEqual([]);
    expect(await all(site.db, 'mistakes')).toHaveLength(4);
    await expectSame('players', 'games', 'mistakes');
    expect((await all(site.db, 'players'))[0]).toMatchObject({
      account_id: accountId,
      chesscom_username: 'bob',
    });
  });

  it('merges the same chess.com player, and keeps the training done on each side', async () => {
    const there = await addPlayer(site.db, 'ann', { accountId, chesscomUsername: 'ann' });
    const here = await addPlayer(app.db, 'ann', { chesscomUsername: 'ann' });
    const both = await addGame(site.db, there, 'both');
    const mine = await addGame(app.db, here, 'both');
    await addGame(site.db, there, 'site');
    await addGame(app.db, here, 'app');
    await site.db.insert(mistakes).values(mistake(there, both));
    const [reviewed] = await app.db
      .insert(mistakes)
      .values({ ...mistake(here, mine), reviewedAt: new Date() })
      .returning({ id: mistakes.id });
    await app.db.insert(badges).values({ playerId: here, key: 'first-win' });
    await site.db.insert(badges).values({ playerId: there, key: 'streak' });

    await pass();
    expect(rejections).toEqual([]);
    await expectSame('players', 'games', 'mistakes', 'badges');
    const [player, ...others] = await all(site.db, 'players');
    expect(others).toEqual([]);
    expect(player).toMatchObject({ id: there, handle: 'ann', chesscom_username: 'ann' });
    expect((await all(app.db, 'games')).map((g) => g.external_id).sort()).toEqual([
      'app',
      'both',
      'site',
    ]);
    expect((await all(site.db, 'mistakes')).map((m) => m.id)).toEqual([reviewed!.id]);
    expect(await all(app.db, 'badges')).toHaveLength(2);
  });

  it('keeps different players apart when their handles are the same', async () => {
    await addPlayer(site.db, 'sam', { accountId });
    await addPlayer(site.db, 'kim');
    await addPlayer(app.db, 'sam');
    await addPlayer(app.db, 'kim');
    await pass();
    await pass();
    expect(rejections).toEqual([]);
    const mine = (await all(site.db, 'players')).filter((p) => p.account_id === accountId);
    expect(await all(app.db, 'players')).toEqual(mine);
    expect(mine.map((p) => String(p.handle).split('.')[0]).sort()).toEqual(['kim', 'sam', 'sam']);
    for (const { handle } of mine) expect(handle).toMatch(/^[a-z]{3}(\.[0-9a-f]{6})?$/);
  });

  it('settles edits, deletes and a game both sides imported while apart', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    const removedHere = await addGame(site.db, ann, 'removed-here');
    const removedThere = await addGame(site.db, ann, 'removed-there');
    await pass();

    await app.db.delete(games).where(eq(games.id, removedHere));
    await site.db.delete(games).where(eq(games.id, removedThere));
    await app.db.update(players).set({ coachSupport: 1 });
    await nextMoment();
    await site.db.update(players).set({ coachSupport: 3 });
    const mine = await addGame(app.db, ann, 'both');
    const theirs = await addGame(site.db, ann, 'both');
    await site.db.insert(mistakes).values(mistake(ann, theirs));
    const [reviewed] = await app.db
      .insert(mistakes)
      .values({ ...mistake(ann, mine), reviewedAt: new Date() })
      .returning({ id: mistakes.id });
    await app.db.insert(mistakeContexts).values({ mistakeId: reviewed!.id, ...context });
    const early = await addGame(site.db, ann, 'analysed-here', 'pending');
    const analysed = await addGame(app.db, ann, 'analysed-here');

    await pass();
    await pass();
    expect(rejections).toEqual([]);
    await expectSame('players', 'games', 'mistakes', 'mistake_contexts');
    expect((await all(app.db, 'players'))[0]).toMatchObject({ coach_support: 3 });
    const ids = (await all(app.db, 'games')).map((g) => g.id);
    expect(ids.sort()).toEqual([theirs, analysed].sort());
    expect(ids).not.toContain(early);
    expect((await all(site.db, 'mistakes')).map((m) => m.id)).toEqual([reviewed!.id]);
  });

  it('unlinks a site on both sides, whichever side changed the player last', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId, lichessUsername: 'ann-l' });
    const bob = await addPlayer(site.db, 'bob', { accountId, lichessUsername: 'bob-l' });
    await pass();
    await playerRepo(site.db).unlink(ann, 'lichess');
    await app.db.update(players).set({ coachSupport: 2 }).where(eq(players.id, ann));
    await playerRepo(app.db).unlink(bob, 'lichess');
    await site.db.update(players).set({ coachSupport: 2 }).where(eq(players.id, bob));
    await pass();
    await pass();
    await expectSame('players');
    for (const row of await all(site.db, 'players')) {
      expect(row).toMatchObject({ lichess_username: null, coach_support: 2 });
    }
  });

  it('keeps a site linked on each side while apart', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    await pass();
    await playerRepo(site.db).setLichess(ann, 'ann-l');
    await playerRepo(app.db).setChesscom(ann, 'ann-c');
    await pass();
    await pass();
    await expectSame('players');
    expect((await all(site.db, 'players'))[0]).toMatchObject({
      chesscom_username: 'ann-c',
      lichess_username: 'ann-l',
    });
  });

  it('never mixes the lines of a camp programme started on each side', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    await pass();
    const program = 'italian-black';
    const linesOf = (uci: string) => [{ position: 'p', uci, san: uci, own: true }];
    const start = async (db: Db, uci: string) => {
      await db
        .insert(campPrograms)
        .values({ playerId: ann, program, rating: 1500, lines: linesOf(uci) });
      await db
        .insert(campMoves)
        .values({ playerId: ann, program, position: 'p', uci, card: { lastReview: uci } });
    };
    await start(app.db, 'e7e5');
    await nextMoment();
    await start(site.db, 'c7c5');
    await pass();
    await pass();
    expect(rejections).toEqual([]);
    await expectSame('camp_programs', 'camp_moves');
    expect(await all(app.db, 'camp_programs')).toMatchObject([{ lines: linesOf('c7c5') }]);
    expect((await all(app.db, 'camp_moves')).map((m) => m.uci).sort()).toEqual(['c7c5', 'e7e5']);
  });

  it('keeps the newest of two goals and two mistakes made apart', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    const game = await addGame(site.db, ann, 'g');
    await pass();
    const goal = (kind: 'accuracy' | 'rating', target: number) => ({ playerId: ann, kind, target });
    await app.db.insert(goals).values(goal('accuracy', 1));
    await nextMoment();
    await site.db.insert(goals).values([goal('accuracy', 2), goal('rating', 2)]);
    await nextMoment();
    await app.db.insert(goals).values(goal('rating', 3));
    await nextMoment();
    await site.db.insert(mistakes).values(mistake(ann, game));
    await nextMoment();
    await app.db.insert(mistakes).values({ ...mistake(ann, game), best: 'c2c4' });
    await pass();
    await pass();
    await expectSame('goals', 'mistakes');
    const targets = (await all(app.db, 'goals')).map((g) => [g.kind, g.target]);
    expect(Object.fromEntries(targets)).toEqual({ accuracy: 2, rating: 3 });
    expect(await all(app.db, 'mistakes')).toMatchObject([{ best: 'c2c4' }]);
  });

  it.each(['the app', 'the site'] as const)(
    'keeps the training %s did on a game the other side analysed later',
    async (trainer) => {
      const ann = await addPlayer(site.db, 'ann', { accountId });
      const game = await addGame(site.db, ann, 'g', 'pending');
      await pass();
      const [trained, later] = trainer === 'the app' ? [app.db, site.db] : [site.db, app.db];
      const card = { lastReview: '2026-12-01T00:00:00Z' };
      const insertMistake = async (db: Db, reviewed: object | null) => {
        const [row] = await db
          .insert(mistakes)
          .values(mistake(ann, game))
          .returning({ id: mistakes.id });
        await db.insert(mistakeContexts).values({
          mistakeId: row!.id,
          ...context,
          familyId: reviewed ? 'trained' : 'later',
          card: reviewed,
        });
        await db.insert(endgameMistakes).values({
          ...endgame(ann, game),
          best: reviewed ? 'e1d1' : 'e1f1',
          card: reviewed,
        });
        return row!.id;
      };
      const mine = await insertMistake(trained, card);
      await trained.insert(puzzleAttempts).values({
        playerId: ann,
        source: 'mistake',
        puzzleId: mine,
        success: true,
        timeMs: 1000,
      });
      await trained.insert(revengeEncounters).values({
        playerId: ann,
        mistakeId: mine,
        sessionId: crypto.randomUUID(),
        ply: 3,
        fen: 'start',
        outcome: 'fixed',
        played: 'd2d4',
      });
      await nextMoment();
      await insertMistake(later, null);

      await pass();
      await pass();
      await expectSame(
        'mistakes',
        'mistake_contexts',
        'endgame_mistakes',
        'puzzle_attempts',
        'revenge_encounters',
      );
      const [kept, ...others] = await all(site.db, 'mistakes');
      expect(others).toEqual([]);
      const of = { mistake_id: kept!.id };
      expect(await all(site.db, 'mistake_contexts')).toMatchObject([
        { ...of, card, family_id: 'later' },
      ]);
      expect(await all(site.db, 'revenge_encounters')).toMatchObject([of]);
      expect(await all(site.db, 'puzzle_attempts')).toMatchObject([{ puzzle_id: kept!.id }]);
      expect(await all(site.db, 'endgame_mistakes')).toMatchObject([{ card, best: 'e1f1' }]);
    },
  );

  it('keeps the training of an endgame mistake found again under another id', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    const game = await addGame(site.db, ann, 'g');
    await site.db.insert(endgameMistakes).values(endgame(ann, game));
    await pass();
    const card = { lastReview: '2026-12-01T00:00:00Z' };
    await app.db.update(endgameMistakes).set({ card });
    await nextMoment();
    await site.db.delete(endgameMistakes);
    await site.db.insert(endgameMistakes).values({ ...endgame(ann, game), best: 'e1f1' });
    await pass();
    await pass();
    await expectSame('endgame_mistakes');
    expect(await all(app.db, 'endgame_mistakes')).toMatchObject([{ card, best: 'e1f1' }]);
  });

  it('keeps an endgame trained here after another device replaced it', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    const game = await addGame(site.db, ann, 'g');
    await site.db.insert(endgameMistakes).values(endgame(ann, game));
    await pass();
    const [shared] = await all(site.db, 'endgame_mistakes');
    const other = { ...shared!, id: crypto.randomUUID(), card: { lastReview: '2026-11-30' } };
    await nextMoment();
    const changedAt = new Date().toISOString();
    await nextMoment();
    const card = { lastReview: '2026-12-01T00:00:00Z' };
    await app.db.update(endgameMistakes).set({ card });
    await nextMoment();
    await changesRepo(site.db).push(accountId, 'other', [
      { table: 'endgame_mistakes', key: { id: other.id }, row: other, changedAt },
    ]);
    await pass();
    await pass();
    await expectSame('endgame_mistakes');
    expect(await all(app.db, 'endgame_mistakes')).toMatchObject([{ id: shared!.id, card }]);
  });

  it('keeps the positions of a game both sides wait to analyse', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    await pass();
    await addGame(app.db, ann, 'both', 'running');
    const theirs = await addGame(site.db, ann, 'both', 'running');
    await site.db.insert(gamePositions).values({
      gameId: theirs,
      playerId: ann,
      ply: 1,
      position: 'p',
      moveUci: 'e2e4',
      moveSan: 'e4',
    });
    await pass();
    expect(await all(app.db, 'games')).toMatchObject([{ id: theirs, analysis_status: 'pending' }]);
    expect(await all(app.db, 'game_positions')).toHaveLength(1);
  });

  it('keeps two chess.com players apart when they share a Lichess name', async () => {
    const lichessUsername = 'shared';
    await addPlayer(site.db, 'ann', { accountId, chesscomUsername: 'ann', lichessUsername });
    await addPlayer(app.db, 'bob', { chesscomUsername: 'bob', lichessUsername });
    await pass();
    await pass();
    expect(await all(app.db, 'players')).toHaveLength(2);
    await expectSame('players');
  });

  it('says which player each handle became', async () => {
    await addPlayer(site.db, 'bobby', { accountId, chesscomUsername: 'bob' });
    await addPlayer(site.db, 'sam', { accountId });
    await addPlayer(site.db, 'kim');
    await addPlayer(app.db, 'bob', { chesscomUsername: 'bob' });
    await addPlayer(app.db, 'sam');
    await addPlayer(app.db, 'kim');
    await pass();
    await pass();
    const { renames } = await onlineSyncRepo(app.db).state(accountId);
    const to = Object.fromEntries(renames.map((r) => [r.from, r.to]));
    expect(renames).toHaveLength(3);
    expect(to).toMatchObject({
      bob: 'bobby',
      sam: expect.stringMatching(/^sam\./),
      kim: expect.stringMatching(/^kim\./),
    });
  });

  it('goes on where it was cut', async () => {
    const ann = await addPlayer(site.db, 'ann', { accountId });
    for (let i = 0; i < 6; i += 1) await addGame(site.db, ann, `site-${i}`);
    const bob = await addPlayer(app.db, 'bob');
    for (let i = 0; i < 6; i += 1) await addGame(app.db, bob, `app-${i}`);
    for (const failAfter of [1, 1, 2]) {
      await expect(pass({ pageRows: 2, pushMax: 2, failAfter })).rejects.toThrow('offline');
      expect((await onlineSyncRepo(app.db).state(accountId)).syncedAt).toBeNull();
    }
    await pass({ pageRows: 2, pushMax: 2 });
    await expectSame('players', 'games');
    expect(await all(app.db, 'games')).toHaveLength(12);
    expect((await onlineSyncRepo(app.db).state(accountId)).mergedAt).not.toBeNull();
  });

  it('copies the data before a merge, and only this time', async () => {
    const repo = onlineSyncRepo(app.db);
    await addPlayer(app.db, 'bob');
    await repo.backup();
    await repo.backup();
    const kept = await app.db.execute(sql`select handle from before_online.players`);
    expect(kept.map((row) => row.handle)).toEqual(['bob']);
    await repo.dropBackup();
    const left = await app.db.execute(
      sql`select 1 from information_schema.schemata where schema_name = 'before_online'`,
    );
    expect(left).toHaveLength(0);
  });
});
