import { describe, expect, it } from 'vitest';
import {
  accuracyTrend,
  progressTrend,
  ratingSeries,
  rollingMean,
  type ProgressGame,
} from './progress.js';

let n = 0;
const game = (over: Partial<ProgressGame> = {}): ProgressGame => ({
  id: `g${++n}`,
  playedAt: '2026-11-01T12:00:00Z',
  source: 'chesscom',
  timeClass: 'rapid',
  outcome: 'win',
  rating: 1000,
  accuracy: null,
  blunders: null,
  ...over,
});

describe('ratingSeries', () => {
  it('splits by site and time class, most games first', () => {
    const series = ratingSeries([
      game({ timeClass: 'blitz', rating: 900 }),
      game({ rating: 1000 }),
      game({ rating: 1010 }),
      game({ source: 'lichess', rating: 1300 }),
      game({ source: 'pgn', rating: 2000 }),
      game({ source: 'app', rating: null }),
      game({ timeClass: null }),
    ]);
    expect(series.map((s) => [s.source, s.timeClass, s.points.map((p) => p.rating)])).toEqual([
      ['chesscom', 'rapid', [1000, 1010]],
      ['chesscom', 'blitz', [900]],
      ['lichess', 'rapid', [1300]],
    ]);
  });
});

describe('rollingMean', () => {
  it('averages over a window that grows at the start', () => {
    expect(rollingMean([2, 4, 6, 8], 2)).toEqual([2, 3, 5, 7]);
    expect(rollingMean([], 3)).toEqual([]);
  });
});

describe('progressTrend', () => {
  const now = new Date('2026-12-03T12:00:00Z');

  it('is null without a rated game', () => {
    expect(progressTrend([game({ source: 'app', rating: null })], now)).toBeNull();
  });

  it('measures the rating change since the trend window opened', () => {
    const trend = progressTrend(
      [
        game({ playedAt: '2026-10-01T00:00:00Z', rating: 950 }),
        game({ playedAt: '2026-10-20T00:00:00Z', rating: 980 }),
        game({ playedAt: '2026-11-20T00:00:00Z', rating: 1000 }),
        game({ playedAt: '2026-12-01T00:00:00Z', rating: 1025 }),
      ],
      now,
    );
    expect(trend).toMatchObject({ rating: 1025, change: 45, accuracy: null });
  });

  it('has no change when every game is recent', () => {
    expect(progressTrend([game({ playedAt: '2026-12-01T00:00:00Z' })], now)?.change).toBeNull();
  });

  it('compares the last ten accuracies of the series with the ten before', () => {
    const games = [
      ...Array.from({ length: 5 }, () => game({ accuracy: 50 })),
      ...Array.from({ length: 10 }, () => game({ accuracy: 70 })),
      ...Array.from({ length: 10 }, () => game({ accuracy: 80, rating: null })),
      game({ timeClass: 'blitz', accuracy: 10 }),
      game({ source: 'app', rating: null, accuracy: 10 }),
    ];
    expect(progressTrend(games, now)?.accuracy).toEqual({
      recent: 80,
      games: 10,
      before: 70,
      beforeGames: 10,
    });
    expect(progressTrend(games.slice(0, 3), now)?.accuracy).toEqual({
      recent: 50,
      games: 3,
      before: null,
      beforeGames: 0,
    });
  });
});

describe('accuracyTrend', () => {
  it('reads unrated games too', () => {
    const games = [
      game({ source: 'pgn', rating: null, accuracy: 60 }),
      game({ source: 'app', rating: null, accuracy: null }),
      game({ source: 'app', rating: null, accuracy: 80 }),
    ];
    expect(accuracyTrend(games)).toEqual({ recent: 70, games: 2, before: null, beforeGames: 0 });
    expect(accuracyTrend([game({ accuracy: null })])).toBeNull();
  });

  it('says how many games each mean covers while few are analysed', () => {
    const games = Array.from({ length: 13 }, (_, i) => game({ accuracy: i < 3 ? 60 : 80 }));
    expect(accuracyTrend(games)).toEqual({ recent: 80, games: 10, before: 60, beforeGames: 3 });
  });
});
