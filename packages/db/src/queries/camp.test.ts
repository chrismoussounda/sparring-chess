import { describe, expect, it } from 'vitest';
import { campMoves, camps } from '../schema/camp.js';
import { analyses, games } from '../schema/games.js';
import { players } from '../schema/players.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { campProgramRepo, campRepo, savedCampRepo } from './camp.js';
import { reviewRepo } from './review.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';
const FEN = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const now = new Date('2026-12-23T12:00:00Z');
const tomorrow = new Date('2026-12-24T12:00:00Z');
const content = { lessonPositions: [], endgameLessons: [], openings: [] };

describe.skipIf(!testDatabaseUrl)('campRepo', () => {
  it('saves a position once, reviews it when due and stores the grade', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t1', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = campRepo(db);
      const input = {
        color: 'white' as const,
        moves: ['e2e4', 'c7c5'],
        fen: FEN,
        opening: null,
        elo: 1200,
      };
      const id = await repo.save(playerId, input, now, true);
      expect(await repo.save(playerId, input, tomorrow, true)).toBe(id);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(now);

      const review = reviewRepo(db);
      expect(await review.due(playerId, now, 20, content)).toEqual([
        { source: 'camp', id, fen: FEN, dueAt: now },
      ]);

      expect(
        await repo.graded(playerId, id, { due: tomorrow.toISOString() }, tomorrow, true, now),
      ).toBe(true);
      expect(await repo.graded(playerId, id, {}, tomorrow, false, now)).toBe(false);
      expect(await review.count(playerId, now, content)).toBe(0);
      expect(await repo.get(playerId, id)).toMatchObject({
        moves: ['e2e4', 'c7c5'],
        timesSeen: 1,
        nextDueAt: tomorrow,
      });
      expect(await repo.get('00000000-0000-0000-0000-000000000000', id)).toBeNull();

      const later = new Date('2027-01-20T12:00:00Z');
      await repo.graded(playerId, id, {}, later, true, tomorrow);
      expect(await repo.save(playerId, input, tomorrow, false)).toBe(id);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(later);
      await repo.save(playerId, input, tomorrow, true);
      expect((await repo.get(playerId, id))?.nextDueAt).toEqual(tomorrow);
    }));
});

describe.skipIf(!testDatabaseUrl)('savedCampRepo', () => {
  it('keeps one camp per plan, lists the last played first and drops a plan with its copies', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t2', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = savedCampRepo(db);
      const italian = {
        plan: 'white|italian|1200|human',
        color: 'white' as const,
        opening: 'italian',
        elo: 1200,
        personality: 'human' as const,
        moves: ['e2e4', 'e7e5'],
        judged: [{ verdict: 'logical', principles: ['centre-pawn'] }],
      };
      const free = {
        ...italian,
        plan: 'black||1600|limited',
        color: 'black' as const,
        opening: null,
      };
      const id = await repo.save(playerId, italian, now);
      await repo.save(playerId, free, now);
      const longer = { ...italian, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] };
      expect(await repo.save(playerId, longer, tomorrow)).toBe(id);

      const list = await repo.list(playerId);
      expect(list.map((c) => c.plan)).toEqual([italian.plan, free.plan]);
      expect(list[0]).toMatchObject({ id, moves: longer.moves, updatedAt: tomorrow });

      // A copy another device made offline, as a sync push would bring it.
      await db.insert(camps).values({ playerId, ...italian, createdAt: now, updatedAt: now });
      expect(await repo.list(playerId)).toHaveLength(2);
      expect(await repo.remove('00000000-0000-0000-0000-000000000000', id)).toBe(false);
      expect(await repo.remove(playerId, id)).toBe(true);
      expect((await repo.list(playerId)).map((c) => c.plan)).toEqual([free.plan]);
    }));
});

describe.skipIf(!testDatabaseUrl)('campProgramRepo', () => {
  it('starts a programme once and keeps its progress', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t9', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = campProgramRepo(db);
      const id = 'italian-black';
      const reply = { position: START, uci: 'e2e4', san: 'e4', own: false, card: null };
      const mine = { position: AFTER_E4, uci: 'e7e5', san: 'e5', own: true, card: null };
      const card = { lastReview: now.toISOString() };
      const review = { ...mine, card, success: true, hints: 0, timeMs: 900 };
      expect(await repo.understood(playerId, id, now)).toBe(false);
      await repo.start(playerId, id, 1500, now);
      expect(await repo.get(playerId, id)).toMatchObject({ rating: 1500, lines: null });
      expect(
        await repo.saveLines(playerId, id, [reply, mine], { startedAt: tomorrow, at: now }),
      ).toBe(false);
      const when = { startedAt: now, at: now };
      expect(await repo.saveLines(playerId, id, [reply, mine], when)).toBe(true);
      expect(await repo.review(playerId, id, review)).toBe(true);
      expect(await repo.review(playerId, id, { ...review, ...reply, card })).toBe(false);
      expect(await repo.saveLines(playerId, id, [reply], when)).toBe(false);
      expect(await repo.understood(playerId, id, now)).toBe(true);
      await repo.reach(playerId, id, 2, now);
      await repo.reach(playerId, id, 1, now);
      await repo.start(playerId, id, 1900, tomorrow);
      const timed = { timeMs: 1, hints: 0 };
      const missed = { stage: 'decide', key: 'a|b', success: false, ...timed } as const;
      await repo.attempt(playerId, id, { ...missed, at: tomorrow });
      await repo.attempt(playerId, id, {
        ...{ ...missed, stage: 'play', key: 'c', success: true },
        at: new Date(tomorrow.getTime() + 1000),
      });
      await repo.attempt(playerId, id, { ...missed, at: new Date(now.getTime() - 1000) });
      await repo.attempt(playerId, 'italian-white', { ...missed, at: tomorrow });
      expect(await repo.list(playerId)).toEqual([
        {
          program: id,
          rating: 1500,
          lines: [reply, { ...mine, card }],
          understood: true,
          reached: 2,
          startedAt: now,
          attempts: [
            { stage: 'decide', key: 'a|b', success: false },
            { stage: 'play', key: 'c', success: true },
          ],
        },
      ]);
      expect(await repo.remove(playerId, id)).toBe(true);
      expect(await repo.get(playerId, id)).toBeNull();
      expect(await repo.saveLines(playerId, id, [reply], when)).toBe(false);
      expect(await db.select().from(campMoves)).toEqual([]);
    }));

  it('finds the last winning position of the games the player did not win', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'camp.t10', displayName: 'Camp', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const add = async (
        externalId: string,
        game: { result: string; myColor: 'white' | 'black'; day: number },
        wins: number[],
        start = `${START} 0 1`,
      ) => {
        const [row] = await db
          .insert(games)
          .values({
            ...{ playerId, source: 'pgn', externalId, pgn: '', white: 'a', black: 'b' },
            ...{ result: game.result, myColor: game.myColor },
            playedAt: new Date(Date.UTC(2026, 11, game.day)),
          })
          .returning({ id: games.id });
        await db.insert(analyses).values(
          wins.map((winBefore, i) => ({
            ...{ gameId: row!.id, ply: i + 1, moveUci: `a${i + 1}`, multipv: [] },
            fen: i === 0 ? start : FEN,
            ...{ classification: 'good', winBefore, winAfter: 50, depth: 14 },
          })),
        );
        return row!.id;
      };
      const drawn = { result: '1/2-1/2', myColor: 'black', day: 1 } as const;
      const lost = { result: '0-1', myColor: 'white', day: 2 } as const;
      const first = await add('drawn', drawn, [50, 85, 90, 81, 95, 40]);
      const second = await add('lost', lost, [50, 50, 80, 99]);
      await add('won', { ...lost, result: '1-0' }, [50, 50, 90, 10]);
      await add('unfinished', { ...lost, result: '*' }, [50, 50, 90, 10]);
      await add('never ahead', lost, [50, 99, 79, 99]);
      await add('set up', lost, [50, 50, 90, 10], FEN);

      const repo = campProgramRepo(db);
      expect(await repo.thrownWins(playerId, 9)).toEqual([
        {
          ...{ gameId: second, ply: 3, color: 'white', moves: ['a1', 'a2'] },
          ...{ white: 'a', black: 'b', playedAt: new Date('2026-12-02T00:00:00Z') },
        },
        {
          ...{ gameId: first, ply: 4, color: 'black', moves: ['a1', 'a2', 'a3'] },
          ...{ white: 'a', black: 'b', playedAt: new Date('2026-12-01T00:00:00Z') },
        },
      ]);
      expect(await repo.thrownWins(playerId, 1)).toHaveLength(1);
    }));
});
