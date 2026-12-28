import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '../client.js';
import { campMoves, campPrograms } from '../schema/camp.js';
import { endgameLessons } from '../schema/endgames.js';
import { goals } from '../schema/goals.js';
import { learnSyncs, lessonProgress } from '../schema/lessons.js';
import { visionScores } from '../schema/vision.js';
import {
  coachMessages,
  games,
  mistakeContexts,
  mistakes,
  openingFixes,
  puzzleAttempts,
  repertoireMoves,
  revengeEncounters,
} from '../schema/games.js';
import { deviceTokens, players } from '../schema/players.js';
import { puzzleRatings } from '../schema/puzzles.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { MERGE_RULES, mergePlayers } from './merge.js';

async function player(db: Db, handle: string, chesscomUsername: string | null = null) {
  const [row] = await db
    .insert(players)
    .values({ handle, displayName: handle, chesscomUsername, origin: 'sparring' })
    .returning({ id: players.id });
  return row!.id;
}

async function game(
  db: Db,
  playerId: string,
  externalId: string,
  source: 'app' | 'chesscom' = 'chesscom',
) {
  const [row] = await db
    .insert(games)
    .values({
      playerId,
      source,
      externalId,
      pgn: `[Event "${externalId}"]\n\n1. e4 1-0`,
      white: 'w',
      black: 'b',
      result: '1-0',
      playedAt: new Date('2026-11-01T00:00:00Z'),
      myColor: 'white',
    })
    .returning({ id: games.id });
  return row!.id;
}

async function mistake(db: Db, playerId: string, gameId: string, lastReview: string | null) {
  const [row] = await db
    .insert(mistakes)
    .values({
      playerId,
      gameId,
      ply: 1,
      fen: 'start',
      played: 'e2e4',
      best: 'd2d4',
      bestLine: ['d2d4'],
      classification: 'blunder',
      drop: 30,
      phase: 'opening',
    })
    .returning({ id: mistakes.id });
  await db.insert(mistakeContexts).values({
    mistakeId: row!.id,
    openingMoves: [],
    whitePawns: '0',
    blackPawns: '0',
    materialSig: 'x',
    phase: 'opening',
    familyId: 'f',
    card: lastReview ? { lastReview } : null,
  });
  return row!.id;
}

describe.skipIf(!testDatabaseUrl)('mergePlayers', () => {
  it('has a rule for every table with a player_id', () =>
    withRollback(async (db) => {
      const rows = await db.execute<{ table_name: string }>(sql`
        select table_name from information_schema.columns
        where column_name = 'player_id' and table_schema = 'public'
          and table_name <> 'sync_changes'`);
      expect(rows.map((r) => r.table_name).sort()).toEqual(Object.keys(MERGE_RULES).sort());
    }));

  it('moves every row, keeps the newer card of a shared game and deletes the old player', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.a1');
      const into = await player(db, 'merge-b', 'merge-b');
      await db.insert(deviceTokens).values({ playerId: from, tokenHash: 'merge-token' });
      const appGame = await game(db, from, 'session-1', 'app');
      const sharedFrom = await game(db, from, 'shared');
      const sharedInto = await game(db, into, 'shared');
      const fromCard = await mistake(db, from, sharedFrom, '2026-11-05T00:00:00Z');
      const intoCard = await mistake(db, into, sharedInto, '2026-11-02T00:00:00Z');
      await db.insert(puzzleAttempts).values({
        playerId: into,
        source: 'mistake',
        puzzleId: intoCard,
        success: false,
        timeMs: 1000,
      });

      await mergePlayers(db, from, into);

      expect(await db.select().from(players).where(eq(players.id, from))).toEqual([]);
      const owned = await db.select({ id: games.id }).from(games).where(eq(games.playerId, into));
      expect(owned.map((g) => g.id).sort()).toEqual([appGame, sharedInto].sort());
      const kept = await db
        .select({ id: mistakes.id, gameId: mistakes.gameId, playerId: mistakes.playerId })
        .from(mistakes)
        .where(eq(mistakes.playerId, into));
      expect(kept).toEqual([{ id: fromCard, gameId: sharedInto, playerId: into }]);
      const attempts = await db
        .select({ puzzleId: puzzleAttempts.puzzleId })
        .from(puzzleAttempts)
        .where(eq(puzzleAttempts.playerId, into));
      expect(attempts).toEqual([{ puzzleId: fromCard }]);
      const tokens = await db
        .select({ playerId: deviceTokens.playerId })
        .from(deviceTokens)
        .where(eq(deviceTokens.tokenHash, 'merge-token'));
      expect(tokens).toEqual([{ playerId: into }]);
    }));

  it.each(['from', 'into'] as const)(
    'keeps the trained card of `%s` over an untrained one made later',
    (side) =>
      withRollback(async (db) => {
        const from = await player(db, 'merge.t1');
        const into = await player(db, 'merge-t2', 'merge-t2');
        const lastReview = (of: 'from' | 'into') => (of === side ? '2026-11-02T00:00:00Z' : null);
        const cards = {
          from: await mistake(db, from, await game(db, from, 'g'), lastReview('from')),
          into: await mistake(db, into, await game(db, into, 'g'), lastReview('into')),
        };
        const lesson = (playerId: string, of: 'from' | 'into') => ({
          playerId,
          lessonId: 'l1',
          card: { lastReview: lastReview(of) },
        });
        await db.insert(endgameLessons).values([lesson(from, 'from'), lesson(into, 'into')]);

        await mergePlayers(db, from, into);

        expect(
          await db.select({ id: mistakes.id }).from(mistakes).where(eq(mistakes.playerId, into)),
        ).toEqual([{ id: cards[side] }]);
        const lessons = await db
          .select({ card: endgameLessons.card })
          .from(endgameLessons)
          .where(eq(endgameLessons.playerId, into));
        expect(lessons).toEqual([{ card: { lastReview: '2026-11-02T00:00:00Z' } }]);
      }),
  );

  it('keeps the lines of one side of a camp programme, and the later card of each move', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.p1');
      const into = await player(db, 'merge-p2', 'merge-p2');
      const program = 'italian-black';
      const lines = [{ position: 'p', uci: 'e7e5', san: 'e5', own: true }];
      const row = { program, rating: 1500 };
      await db.insert(campPrograms).values([
        { ...row, playerId: from, lines, reached: 2, updatedAt: new Date('2026-12-01T00:00:00Z') },
        { ...row, playerId: into, updatedAt: new Date('2026-12-02T00:00:00Z') },
      ]);
      const card = (day: string) => ({ lastReview: `2026-12-${day}T00:00:00Z` });
      const move = (playerId: string, uci: string, day: string) => ({
        ...{ playerId, program, position: 'p', uci, card: card(day) },
      });
      await db
        .insert(campMoves)
        .values([
          move(from, 'e7e5', '05'),
          move(into, 'e7e5', '03'),
          move(from, 'c7c5', '03'),
          move(into, 'c7c5', '05'),
        ]);

      await mergePlayers(db, from, into);

      expect(await db.select().from(campPrograms)).toMatchObject([
        { playerId: into, lines, reached: 2 },
      ]);
      const cards = await db
        .select({ uci: campMoves.uci, card: campMoves.card })
        .from(campMoves)
        .where(eq(campMoves.playerId, into))
        .orderBy(campMoves.uci);
      expect(cards).toEqual([
        { uci: 'c7c5', card: card('05') },
        { uci: 'e7e5', card: card('05') },
      ]);
    }));

  it('keeps what was chosen or dismissed last over the trained row it replaces', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.u1');
      const into = await player(db, 'merge-u2', 'merge-u2');
      const trained = { lastReview: '2026-11-02T00:00:00Z' };
      const spot = (playerId: string) => ({ playerId, color: 'white' as const, position: 'p' });
      const move = (playerId: string, uci: string, card: object | null) => ({
        ...spot(playerId),
        uci,
        san: uci,
        own: true,
        card,
      });
      await db
        .insert(repertoireMoves)
        .values([move(from, 'e2e4', trained), move(into, 'd2d4', null)]);
      const fix = (playerId: string, habitUci: string, card: object | null) => ({
        ...spot(playerId),
        line: [],
        habitUci,
        habitSan: habitUci,
        fixUci: 'c2c4',
        fixSan: 'c4',
        card,
      });
      const dismissed = { position: 'q', dismissedAt: new Date() };
      const otherFix = { position: 'r', fixUci: 'g1f3', fixSan: 'Nf3' };
      await db
        .insert(openingFixes)
        .values([
          fix(from, 'a2a3', trained),
          fix(into, 'h2h3', null),
          { ...fix(from, 'a2a3', trained), position: 'q' },
          { ...fix(into, 'a2a3', null), ...dismissed },
          { ...fix(from, 'a2a3', trained), position: 'r' },
          { ...fix(into, 'a2a3', null), ...otherFix },
        ]);

      await mergePlayers(db, from, into);

      expect(
        await db
          .select({ uci: repertoireMoves.uci })
          .from(repertoireMoves)
          .where(eq(repertoireMoves.playerId, into)),
      ).toEqual([{ uci: 'd2d4' }]);
      expect(
        await db
          .select({
            position: openingFixes.position,
            habit: openingFixes.habitUci,
            fix: openingFixes.fixUci,
            dismissedAt: openingFixes.dismissedAt,
          })
          .from(openingFixes)
          .where(eq(openingFixes.playerId, into))
          .orderBy(openingFixes.position),
      ).toEqual([
        { position: 'p', habit: 'h2h3', fix: 'c2c4', dismissedAt: null },
        { position: 'q', habit: 'a2a3', fix: 'c2c4', dismissedAt: dismissed.dismissedAt },
        { position: 'r', habit: 'a2a3', fix: 'g1f3', dismissedAt: null },
      ]);
    }));

  it('keeps one comment per move and language of a shared game', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.c1');
      const into = await player(db, 'merge-c', 'merge-c');
      const sharedFrom = await game(db, from, 'commented');
      const sharedInto = await game(db, into, 'commented');
      const comment = (playerId: string, gameId: string, ply: number, lang: string) => ({
        playerId,
        gameId,
        ply,
        lang,
        role: 'comment' as const,
        text: `${playerId === from ? 'from' : 'into'} ${ply} ${lang}`,
      });
      await db
        .insert(coachMessages)
        .values([
          comment(from, sharedFrom, 3, 'en'),
          comment(from, sharedFrom, 5, 'en'),
          comment(into, sharedInto, 3, 'en'),
          comment(into, sharedInto, 3, 'fr'),
        ]);

      await mergePlayers(db, from, into);

      const kept = await db
        .select({ text: coachMessages.text })
        .from(coachMessages)
        .where(eq(coachMessages.gameId, sharedInto));
      expect(kept.map((m) => m.text).sort()).toEqual(
        ['from 5 en', 'into 3 en', 'into 3 fr'].sort(),
      );
    }));

  it('keeps the revenge history of the card that goes, once per game', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.e5');
      const into = await player(db, 'merge-f', 'merge-f');
      const fromCard = await mistake(db, from, await game(db, from, 'g'), '2026-11-05T00:00:00Z');
      const intoCard = await mistake(db, into, await game(db, into, 'g'), '2026-11-02T00:00:00Z');
      const [s1, s2] = [crypto.randomUUID(), crypto.randomUUID()];
      const encounter = (playerId: string, mistakeId: string, sessionId: string) => ({
        playerId,
        mistakeId,
        sessionId,
        ply: 1,
        fen: 'start',
        outcome: 'fixed' as const,
        played: 'd2d4',
      });
      await db
        .insert(revengeEncounters)
        .values([
          encounter(into, intoCard, s1),
          encounter(into, intoCard, s2),
          encounter(from, fromCard, s2),
        ]);

      await mergePlayers(db, from, into);

      const kept = await db
        .select({ mistakeId: revengeEncounters.mistakeId, sessionId: revengeEncounters.sessionId })
        .from(revengeEncounters)
        .where(eq(revengeEncounters.playerId, into));
      expect(kept.sort((a, b) => a.sessionId.localeCompare(b.sessionId))).toEqual(
        [
          { mistakeId: fromCard, sessionId: s1 },
          { mistakeId: fromCard, sessionId: s2 },
        ].sort((a, b) => a.sessionId.localeCompare(b.sessionId)),
      );
    }));

  it('keeps the puzzle rating with more games over a newer placement seed', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge.g7');
      const into = await player(db, 'merge-h', 'merge-h');
      await db.insert(puzzleRatings).values([
        { playerId: from, rating: 800, deviation: 350, volatility: 0.06, games: 0 },
        {
          playerId: into,
          rating: 1400,
          deviation: 60,
          volatility: 0.06,
          games: 300,
          updatedAt: new Date('2026-10-01T00:00:00Z'),
        },
      ]);

      await mergePlayers(db, from, into);

      expect(
        await db
          .select({ rating: puzzleRatings.rating })
          .from(puzzleRatings)
          .where(eq(puzzleRatings.playerId, into)),
      ).toEqual([{ rating: 1400 }]);
    }));

  it('keeps the newer row where both have one, and takes the links into lacks', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge-c', 'merge-c');
      const into = await player(db, 'merge.d2');
      await db.update(players).set({ lichessUsername: 'lich-d' }).where(eq(players.id, into));
      const rating = (playerId: string, value: number, at: string) => ({
        playerId,
        rating: value,
        deviation: 200,
        volatility: 0.06,
        updatedAt: new Date(at),
      });
      await db
        .insert(puzzleRatings)
        .values([
          rating(from, 900, '2026-11-03T00:00:00Z'),
          rating(into, 600, '2026-11-01T00:00:00Z'),
        ]);
      const goal = (playerId: string, target: number, at: string) => ({
        playerId,
        kind: 'rating' as const,
        target,
        createdAt: new Date(at),
      });
      await db
        .insert(goals)
        .values([
          goal(from, 1000, '2026-11-01T00:00:00Z'),
          goal(into, 800, '2026-11-02T00:00:00Z'),
        ]);
      const lesson = (playerId: string, best: number, passed: boolean) => ({
        playerId,
        lessonId: 'forks-drills',
        best,
        attempts: 1,
        passedAt: passed ? new Date('2026-11-01T00:00:00Z') : null,
        updatedAt: new Date(passed ? '2026-11-01T00:00:00Z' : '2026-11-05T00:00:00Z'),
      });
      await db.insert(lessonProgress).values([lesson(from, 5, false), lesson(into, 4, true)]);
      const vision = (playerId: string, game: string, best: number, last: number, at: string) => ({
        playerId,
        game,
        best,
        last,
        plays: 2,
        updatedAt: new Date(at),
      });
      await db
        .insert(visionScores)
        .values([
          vision(from, 'find-square', 15, 11, '2026-11-05T00:00:00Z'),
          vision(into, 'find-square', 12, 12, '2026-11-01T00:00:00Z'),
          vision(from, 'knight-route', 5, 5, '2026-11-01T00:00:00Z'),
        ]);

      await mergePlayers(db, from, into);

      const [merged] = await db.select().from(players).where(eq(players.id, into));
      expect(merged).toMatchObject({
        handle: 'merge.d2',
        chesscomUsername: 'merge-c',
        lichessUsername: 'lich-d',
      });
      expect(
        await db
          .select({ rating: puzzleRatings.rating })
          .from(puzzleRatings)
          .where(eq(puzzleRatings.playerId, into)),
      ).toEqual([{ rating: 900 }]);
      expect(
        await db.select({ target: goals.target }).from(goals).where(eq(goals.playerId, into)),
      ).toEqual([{ target: 800 }]);
      expect(
        await db
          .select({
            best: lessonProgress.best,
            attempts: lessonProgress.attempts,
            passedAt: lessonProgress.passedAt,
          })
          .from(lessonProgress)
          .where(eq(lessonProgress.playerId, into)),
      ).toEqual([{ best: 5, attempts: 2, passedAt: new Date('2026-11-01T00:00:00Z') }]);
      const mergedVision = await db
        .select({
          game: visionScores.game,
          best: visionScores.best,
          last: visionScores.last,
          plays: visionScores.plays,
        })
        .from(visionScores)
        .where(eq(visionScores.playerId, into));
      expect(mergedVision.sort((a, b) => a.game.localeCompare(b.game))).toEqual([
        { game: 'find-square', best: 15, last: 11, plays: 4 },
        { game: 'knight-route', best: 5, last: 5, plays: 2 },
      ]);
    }));

  it('keeps one copy of a run both players already sent', () =>
    withRollback(async (db) => {
      const from = await player(db, 'merge-s1');
      const into = await player(db, 'merge-s2');
      const shared = '00000000-0000-4000-8000-000000000001';
      const own = '00000000-0000-4000-8000-000000000002';
      await db.insert(learnSyncs).values([
        { playerId: from, syncId: shared },
        { playerId: from, syncId: own },
        { playerId: into, syncId: shared },
      ]);

      await mergePlayers(db, from, into);

      const rows = await db
        .select({ syncId: learnSyncs.syncId })
        .from(learnSyncs)
        .where(eq(learnSyncs.playerId, into));
      expect(rows.map((r) => r.syncId).sort()).toEqual([shared, own]);
    }));
});
