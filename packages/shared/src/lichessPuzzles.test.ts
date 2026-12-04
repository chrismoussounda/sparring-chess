import { describe, expect, it } from 'vitest';
import {
  initialPuzzleRating,
  isPuzzleTheme,
  lichessGoal,
  pickTheme,
  PUZZLE_THEMES,
  ratePuzzle,
  themeWeights,
} from './lichessPuzzles.js';
import { lichessStart } from './chess/game.js';
import type { Weakness } from './profile.js';

const weakness = (kind: Weakness['kind'], key: string, cost: number): Weakness => ({
  kind,
  key,
  count: 10,
  fixed: 0,
  cost,
  trend: null,
});

describe('ratePuzzle', () => {
  const player = { rating: 1500, deviation: 200, volatility: 0.06, games: 0 };

  it('follows Glicko-2 for one game', () => {
    const next = ratePuzzle(player, { rating: 1400, deviation: 30 }, true);
    expect(next.rating).toBeCloseTo(1563.6, 0);
    expect(next.deviation).toBeCloseTo(175.4, 0);
    expect(next.games).toBe(1);
  });

  it('gains more for a harder puzzle and loses more on an easier one', () => {
    const hard = ratePuzzle(player, { rating: 1800, deviation: 80 }, true);
    const easy = ratePuzzle(player, { rating: 1200, deviation: 80 }, true);
    expect(hard.rating - 1500).toBeGreaterThan(easy.rating - 1500);
    const lostEasy = ratePuzzle(player, { rating: 1200, deviation: 80 }, false);
    const lostHard = ratePuzzle(player, { rating: 1800, deviation: 80 }, false);
    expect(lostEasy.rating).toBeLessThan(lostHard.rating);
  });

  it('settles as the games add up, within the Lichess bounds', () => {
    let rating = initialPuzzleRating(null);
    for (let i = 0; i < 200; i++)
      rating = ratePuzzle(rating, { rating: 1500, deviation: 80 }, i % 2 === 0);
    expect(rating.deviation).toBeGreaterThanOrEqual(45);
    expect(rating.deviation).toBeLessThan(100);
    expect(Math.abs(rating.rating - 1500)).toBeLessThan(60);
  });
});

describe('initialPuzzleRating', () => {
  it('starts from the game rating when known', () => {
    expect(initialPuzzleRating(1320.4)).toMatchObject({ rating: 1320, deviation: 250 });
    expect(initialPuzzleRating(null)).toMatchObject({ rating: 1500, deviation: 350 });
  });
});

describe('themes', () => {
  it('weights the ideas and endgames that are Lichess themes by their cost', () => {
    const weights = themeWeights([
      weakness('idea', 'fork', 6),
      weakness('endgame', 'rookEndgame', 3),
      weakness('opening', 'white|Italian Game', 9),
      weakness('idea', 'notATheme', 4),
      weakness('idea', 'pin', 0),
    ]);
    expect(weights).toEqual([
      { theme: 'fork', weight: 6 },
      { theme: 'rookEndgame', weight: 3 },
    ]);
  });

  it('draws a theme in proportion to its weight', () => {
    const weights = [
      { theme: 'fork', weight: 3 },
      { theme: 'pin', weight: 1 },
    ] as const;
    expect(pickTheme(weights, () => 0)).toBe('fork');
    expect(pickTheme(weights, () => 0.74)).toBe('fork');
    expect(pickTheme(weights, () => 0.76)).toBe('pin');
    expect(pickTheme(weights, () => 0.9999)).toBe('pin');
    expect(pickTheme([], () => 0.5)).toBeNull();
  });

  it('knows the pickable themes', () => {
    expect(new Set(PUZZLE_THEMES).size).toBe(PUZZLE_THEMES.length);
    expect(isPuzzleTheme('backRankMate')).toBe(true);
    expect(isPuzzleTheme('crushing')).toBe(false);
  });

  it('names the goal of a mate in a known number of moves only', () => {
    expect(lichessGoal(['mate', 'mateIn2', 'short'])).toEqual({ goal: 'mate', mateIn: 2 });
    expect(lichessGoal(['mate', 'veryLong'])).toBeNull();
    expect(lichessGoal(['fork', 'advantage'])).toBeNull();
  });
});

describe('lichessStart', () => {
  it("plays the opponent's move and leaves the player's line", () => {
    const start = lichessStart('3rqr1k/2p3pp/pb2bp2/4p3/1P2P3/2Q2N2/1B2B1PP/3RK2R w K - 3 23', [
      'e2a6',
      'd8d1',
      'e1d1',
      'e8a4',
    ]);
    expect(start).toEqual({
      fen: '3rqr1k/2p3pp/Bb2bp2/4p3/1P2P3/2Q2N2/1B4PP/3RK2R b K - 0 23',
      lastMove: 'e2a6',
      line: ['d8d1', 'e1d1', 'e8a4'],
    });
  });
});
