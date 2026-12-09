import { describe, expect, it } from 'vitest';
import { analyses, games, mistakeContexts, mistakes, puzzleAttempts } from '../schema/games.js';
import { lessonProgress } from '../schema/lessons.js';
import { players } from '../schema/players.js';
import { lichessPuzzles, puzzleRatings } from '../schema/puzzles.js';
import { testDatabaseUrl, withRollback } from '../testing/rollback.js';
import type { Db } from '../client.js';
import { skillRepo } from './skills.js';

const day = (d: number) => new Date(Date.UTC(2026, 11, d));

async function newPlayer(db: Db, handle: string) {
  const [player] = await db
    .insert(players)
    .values({ handle, displayName: 'Skills', origin: 'sparring' })
    .returning({ id: players.id });
  return player!.id;
}

describe.skipIf(!testDatabaseUrl)('skillRepo', () => {
  it('gathers lessons, latest theme puzzles and mistakes in the latest analysed games', () =>
    withRollback(async (db) => {
      const playerId = await newPlayer(db, 'skills.t1');
      await db.insert(lessonProgress).values([
        { playerId, lessonId: 'forks-1', best: 3, passedAt: day(1) },
        { playerId, lessonId: 'forks-2', best: 1, passedAt: null },
      ]);

      const puzzle = (id: string, themes: string[]) => ({
        id,
        fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
        moves: ['a1a2', 'h1h2'],
        rating: 800,
        ratingDeviation: 80,
        popularity: 90,
        plays: 100,
        themes,
        importedAt: day(1),
      });
      await db
        .insert(lichessPuzzles)
        .values([puzzle('zzS01', ['fork', 'short']), puzzle('zzS02', ['pin'])]);
      const attempt = (puzzleId: string, success: boolean, d: number) => ({
        playerId,
        source: 'lichess' as const,
        puzzleId,
        success,
        timeMs: 5000,
        at: day(d),
      });
      await db
        .insert(puzzleAttempts)
        .values([
          attempt('zzS01', false, 1),
          attempt('zzS01', true, 2),
          attempt('zzS01', true, 3),
          attempt('zzS02', true, 3),
        ]);

      const game = (externalId: string, d: number, analysisStatus: 'done' | 'pending') => ({
        playerId,
        source: 'app' as const,
        externalId,
        pgn: '',
        white: 'a',
        black: 'b',
        result: '1-0',
        playedAt: day(d),
        myColor: 'white' as const,
        analysisStatus,
      });
      const rows = await db
        .insert(games)
        .values([game('old', 1, 'done'), game('new', 3, 'done'), game('open', 4, 'pending')])
        .returning({ id: games.id });
      for (const [i, row] of rows.entries()) {
        const [mistake] = await db
          .insert(mistakes)
          .values({
            playerId,
            gameId: row.id,
            ply: 1,
            fen: 'start',
            played: 'd2d4',
            best: 'e2e4',
            bestLine: ['e2e4'],
            classification: 'blunder',
            drop: 30,
            phase: 'opening',
          })
          .returning({ id: mistakes.id });
        await db.insert(mistakeContexts).values({
          mistakeId: mistake!.id,
          openingMoves: ['d2d4'],
          whitePawns: '0',
          blackPawns: '0',
          materialSig: 'x',
          phase: 'opening',
          motifTags: ['fork'],
          familyId: `f${i}`,
        });
      }

      const repo = skillRepo(db);
      const skills = [
        { key: 'forks', lessonIds: ['forks-1', 'forks-2'], themes: ['fork'] },
        { key: 'pieces', lessonIds: ['pieces-1'], themes: [] },
      ];
      expect(await repo.evidence(playerId, skills, { puzzles: 2, games: 1 })).toEqual([
        {
          key: 'forks',
          lessons: { passed: 1, total: 2 },
          puzzles: { solved: 2, tried: 2 },
          mistakes: 1,
        },
        {
          key: 'pieces',
          lessons: { passed: 0, total: 1 },
          puzzles: { solved: 0, tried: 0 },
          mistakes: 0,
        },
      ]);
      const [forks] = await repo.evidence(playerId, skills, { puzzles: 20, games: 10 });
      expect(forks!.puzzles).toEqual({ solved: 2, tried: 3 });
      expect(forks!.mistakes).toBe(2);
      expect(await repo.cleanGame(playerId)).toBe(false);
      const [clean] = await db
        .insert(games)
        .values(game('clean', 5, 'done'))
        .returning({ id: games.id });
      const plies = (from: number, to: number) =>
        db.insert(analyses).values(
          Array.from({ length: to - from + 1 }, (_, i) => ({
            gameId: clean!.id,
            ply: from + i,
            fen: '8/8/8/8/8/8/8/8 w - - 0 1',
            moveUci: 'e2e4',
            multipv: [],
            classification: 'good',
            winBefore: 50,
            winAfter: 50,
            depth: 10,
          })),
        );
      await plies(1, 19);
      expect(await repo.cleanGame(playerId)).toBe(false);
      await plies(20, 20);
      expect(await repo.cleanGame(playerId)).toBe(true);
    }));

  it('saves levels and keeps badges once earned', () =>
    withRollback(async (db) => {
      const playerId = await newPlayer(db, 'skills.t2');
      const repo = skillRepo(db);
      await repo.saveLevels(playerId, [
        { skill: 'forks', level: 1 },
        { skill: 'pins', level: 0 },
      ]);
      await repo.saveLevels(playerId, [{ skill: 'forks', level: 3 }]);
      expect((await repo.levels(playerId)).sort((a, b) => a.skill.localeCompare(b.skill))).toEqual([
        { skill: 'forks', level: 3 },
        { skill: 'pins', level: 0 },
      ]);

      expect(await repo.addBadges(playerId, [])).toEqual([]);
      await repo.addBadges(playerId, ['skill:forks']);
      const [first] = await repo.badges(playerId);
      const added = await repo.addBadges(playerId, ['skill:forks', 'skill:pins']);
      expect(added.map((b) => b.key)).toEqual(['skill:pins']);
      const all = await repo.badges(playerId);
      expect(all.map((b) => b.key).sort()).toEqual(['skill:forks', 'skill:pins']);
      expect(all.find((b) => b.key === 'skill:forks')!.earnedAt).toEqual(first!.earnedAt);
    }));

  it('keeps the play rating beside the puzzle rating that seeds it', () =>
    withRollback(async (db) => {
      const playerId = await newPlayer(db, 'skills.t3');
      const repo = skillRepo(db);
      expect(await repo.playRating(playerId)).toEqual({ play: null, puzzle: null });
      await db
        .insert(puzzleRatings)
        .values({ playerId, rating: 820, deviation: 90, volatility: 0.0625, games: 40 });
      const rating = { rating: 790, deviation: 240, volatility: 0.0625, games: 1 };
      const seen: unknown[] = [];
      await repo.updatePlayRating(playerId, (current) => (seen.push(current), rating));
      await repo.updatePlayRating(playerId, ({ play }) => ({ ...play!, games: play!.games + 1 }));
      expect(seen).toEqual([
        { play: null, puzzle: { rating: 820, deviation: 90, volatility: 0.0625, games: 40 } },
      ]);
      expect(await repo.playRating(playerId)).toEqual({
        play: { ...rating, games: 2 },
        puzzle: { rating: 820, deviation: 90, volatility: 0.0625, games: 40 },
      });
    }));
});
