import { describe, expect, it } from 'vitest';
import { adaptiveLevels } from '../schema/adaptive.js';
import { games, imports, puzzleAttempts } from '../schema/games.js';
import { lessonProgress } from '../schema/lessons.js';
import { players } from '../schema/players.js';
import { lichessPuzzles } from '../schema/puzzles.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import { goalRepo } from './goals.js';

const since = new Date('2026-12-01T00:00:00Z');
const before = new Date('2026-11-20T00:00:00Z');
const after = new Date('2026-12-05T00:00:00Z');

describe.skipIf(!testDatabaseUrl)('goalRepo early goals', () => {
  it('counts games, theme puzzles and lessons since a date, and reads the adaptive rating', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'goals.t1', displayName: 'Goals', origin: 'sparring' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const repo = goalRepo(db);
      expect(await repo.adaptiveRating(playerId)).toBeNull();

      const game = (externalId: string, playedAt: Date) => ({
        playerId,
        source: 'app' as const,
        externalId,
        pgn: '',
        white: 'a',
        black: 'b',
        result: '1-0',
        playedAt,
        myColor: 'white' as const,
      });
      await db.insert(games).values([game('g1', before), game('g2', after), game('g3', after)]);

      const puzzle = (id: string, themes: string[]) => ({
        id,
        fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
        moves: ['a1a2', 'h1h2'],
        rating: 800,
        ratingDeviation: 80,
        popularity: 90,
        plays: 100,
        themes,
        importedAt: after,
      });
      await db
        .insert(lichessPuzzles)
        .values([puzzle('zzG01', ['fork', 'short']), puzzle('zzG02', ['pin'])]);
      const attempt = (puzzleId: string, success: boolean, at: Date) => ({
        playerId,
        source: 'lichess' as const,
        puzzleId,
        success,
        timeMs: 5000,
        at,
      });
      await db
        .insert(puzzleAttempts)
        .values([
          attempt('zzG01', true, after),
          attempt('zzG01', false, after),
          attempt('zzG01', true, before),
          attempt('zzG02', true, after),
        ]);

      const lesson = (lessonId: string, passedAt: Date | null) => ({
        playerId,
        lessonId,
        best: 3,
        passedAt,
      });
      await db
        .insert(lessonProgress)
        .values([lesson('l1', before), lesson('l2', after), lesson('l3', null)]);
      await db.insert(adaptiveLevels).values({ playerId, rating: 550 });

      expect(await repo.gamesPlayed(playerId, since)).toBe(2);
      expect(await repo.themePuzzles(playerId, 'fork', since)).toBe(1);
      expect(await repo.themePuzzles(playerId, 'mateIn1', since)).toBe(0);
      expect(await repo.lessonsPassed(playerId, since)).toBe(1);
      expect(await repo.adaptiveRating(playerId)).toBe(550);
    }));
});

describe.skipIf(!testDatabaseUrl)('goalRepo.ratings', () => {
  it('prefers the site profile rating and falls back to the newest game', () =>
    withRollback(async (db) => {
      const [player] = await db
        .insert(players)
        .values({ handle: 'goals.t2', displayName: 'Ratings', origin: 'chesscom' })
        .returning({ id: players.id });
      const playerId = player!.id;
      const game = (externalId: string, timeClass: 'rapid' | 'blitz', rating: number) => ({
        playerId,
        source: 'chesscom' as const,
        externalId,
        pgn: '',
        white: 'me',
        black: 'them',
        whiteRating: rating,
        result: '1-0',
        playedAt: before,
        myColor: 'white' as const,
        timeClass,
      });
      await db.insert(games).values([game('r1', 'rapid', 1000), game('r2', 'blitz', 900)]);
      const repo = goalRepo(db);
      expect(await repo.ratings(playerId)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ source: 'chesscom', timeClass: 'rapid', rating: 1000 }),
        ]),
      );

      await db.insert(imports).values({
        playerId,
        source: 'chesscom',
        username: 'me',
        ratings: { rapid: 1068 },
        ratingsAt: after,
      });
      const rows = await repo.ratings(playerId);
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ source: 'chesscom', timeClass: 'rapid', rating: 1068 });
      expect(rows[0]!.playedAt).toEqual(after);
      expect(rows[1]).toMatchObject({ source: 'chesscom', timeClass: 'blitz', rating: 900 });
    }));
});
