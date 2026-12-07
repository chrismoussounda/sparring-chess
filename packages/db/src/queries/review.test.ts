import { describe, expect, it } from 'vitest';
import { endgameLessons, endgameMistakes } from '../schema/endgames.js';
import {
  games,
  mistakeContexts,
  mistakes,
  opportunities,
  repertoireMoves,
} from '../schema/games.js';
import { lessonPositions } from '../schema/lessons.js';
import { players } from '../schema/players.js';
import { lichessPuzzleReviews, lichessPuzzles } from '../schema/puzzles.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { reviewRepo } from './review.js';

const FEN = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1';
const now = new Date('2026-12-07T12:00:00Z');
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
const later = new Date('2026-12-08T12:00:00Z');

describe.skipIf(!testDatabaseUrl)('reviewRepo', () => {
  it('merges the due cards of every source, one per lesson and repertoire colour, the longest overdue first', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'review.t1', displayName: 'Review', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const [game] = await db
        .insert(games)
        .values({
          playerId,
          source: 'pgn',
          externalId: 'review-game',
          pgn: '',
          white: 'a',
          black: 'b',
          result: '1-0',
          playedAt: now,
          myColor: 'white',
        })
        .returning({ id: games.id });
      const mistake = (ply: number, puzzle: unknown) => ({
        playerId,
        gameId: game!.id,
        ply,
        fen: FEN,
        played: 'e2e3',
        best: 'e2e4',
        bestLine: ['e2e4'],
        classification: 'blunder',
        drop: 30,
        phase: 'endgame' as const,
        puzzle,
      });
      const [due, skipped, unseen] = await db
        .insert(mistakes)
        .values([mistake(1, {}), mistake(3, { skip: true }), mistake(5, {})])
        .returning({ id: mistakes.id });
      const context = { openingMoves: [], whitePawns: '0', blackPawns: '0', materialSig: 'x' };
      await db.insert(mistakeContexts).values([
        { mistakeId: due!.id, ...context, phase: 'endgame', familyId: 'f', nextDueAt: hoursAgo(2) },
        {
          mistakeId: skipped!.id,
          ...context,
          phase: 'endgame',
          familyId: 'f',
          nextDueAt: hoursAgo(9),
        },
        { mistakeId: unseen!.id, ...context, phase: 'endgame', familyId: 'f' },
      ]);
      await db.insert(lessonPositions).values([
        { playerId, lessonId: 'pins-drills', idx: 2, nextDueAt: hoursAgo(5) },
        { playerId, lessonId: 'pins-drills', idx: 3, nextDueAt: hoursAgo(2) },
        { playerId, lessonId: 'pins-drills', idx: 4, nextDueAt: later },
        { playerId, lessonId: 'pins-drills', idx: 9, nextDueAt: hoursAgo(19) },
        { playerId, lessonId: 'gone-drills', idx: 0, nextDueAt: hoursAgo(20) },
      ]);
      const chance = {
        playerId,
        sessionId: '00000000-0000-4000-8000-000000000001',
        fen: FEN,
        offeredMove: 'e7e5',
        expectedReply: 'e2e4',
        theme: 'fork',
        gain: 3,
        level: 'normal' as const,
        puzzle: {},
      };
      const [missed] = await db
        .insert(opportunities)
        .values([
          { ...chance, ply: 7, taken: false, nextDueAt: hoursAgo(4) },
          { ...chance, ply: 9, taken: true, nextDueAt: hoursAgo(4) },
        ])
        .returning({ id: opportunities.id });
      await db.insert(lichessPuzzles).values({
        id: 'zzR01',
        fen: FEN,
        moves: ['e1d1', 'e8d8'],
        rating: 1200,
        ratingDeviation: 80,
        popularity: 90,
        plays: 100,
        themes: ['endgame'],
        importedAt: now,
      });
      await db
        .insert(lichessPuzzleReviews)
        .values({ playerId, puzzleId: 'zzR01', nextDueAt: hoursAgo(1) });
      await db.insert(endgameLessons).values([
        { playerId, lessonId: 'kq-k', nextDueAt: hoursAgo(3) },
        { playerId, lessonId: 'gone-endgame', nextDueAt: hoursAgo(18) },
      ]);
      const [endgame] = await db
        .insert(endgameMistakes)
        .values({
          playerId,
          gameId: game!.id,
          ply: 40,
          fen: FEN,
          played: 'e2e3',
          best: 'e2e4',
          before: 'win',
          after: 'draw',
          pieces: 3,
          nextDueAt: hoursAgo(6),
        })
        .returning({ id: endgameMistakes.id });
      const position = '4k3/8/8/8/8/8/4P3/4K3 w - -';
      await db.insert(repertoireMoves).values([
        {
          playerId,
          color: 'white',
          position,
          uci: 'e2e4',
          san: 'e4',
          own: true,
          card: { due: hoursAgo(7).toISOString() },
        },
        {
          playerId,
          color: 'white',
          position: '4k3/8/8/8/8/8/3P4/4K3 w - -',
          uci: 'd2d4',
          san: 'd4',
          own: true,
          card: { due: hoursAgo(2).toISOString() },
        },
        { playerId, color: 'black', position, uci: 'e1d1', san: 'Kd1', own: true, card: null },
      ]);

      const repo = reviewRepo(db);
      // pins-drills:9, gone-drills and gone-endgame are no longer in the content.
      const content = {
        lessonPositions: ['pins-drills:2', 'pins-drills:3', 'pins-drills:4'],
        endgameLessons: ['kq-k'],
      };
      const items = await repo.due(playerId, now, 20, content);
      expect(items.map(({ source, id }) => [source, id])).toEqual([
        ['opening', `white:${position}:e2e4`],
        ['endgame', endgame!.id],
        ['lesson', 'pins-drills:2'],
        ['chance', missed!.id],
        ['endgame', 'lesson:kq-k'],
        ['mistake', due!.id],
        ['lichess', 'zzR01'],
      ]);
      expect(items[0]).toMatchObject({ fen: position, dueAt: hoursAgo(7) });
      expect(items[2]!.fen).toBeNull();
      expect(await repo.count(playerId, now, content)).toBe(7);
      expect(await repo.due(playerId, now, 2, content)).toHaveLength(2);
      expect(await repo.count(playerId, hoursAgo(10), content)).toBe(0);
    }));
});
