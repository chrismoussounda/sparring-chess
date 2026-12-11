import type { OpeningStats, PlayerProfile } from './profile.js';

export const PROGRESS_GAMES = 500;
export const PROGRESS_TREND_DAYS = 30;
export const ACCURACY_WINDOW = 10;

export type GameOutcome = 'win' | 'draw' | 'loss';
export type RatedSource = 'chesscom' | 'lichess';

export interface ProgressGame {
  id: string;
  playedAt: string;
  source: 'app' | 'chesscom' | 'lichess' | 'pgn';
  timeClass: string | null;
  outcome: GameOutcome;
  /** Only for chess.com and Lichess games, where the rating is the player's on that site. */
  rating: number | null;
  accuracy: number | null;
  /** Null until the game is analysed. */
  blunders: number | null;
}

export interface ProgressResponse {
  /** Oldest first. */
  games: ProgressGame[];
  openings: OpeningStats[];
  timeTrouble: PlayerProfile['timeTrouble'] | null;
  puzzleRating: { rating: number; games: number } | null;
}

export interface RatingPoint {
  id: string;
  at: string;
  rating: number;
}

export interface RatingSeries {
  source: RatedSource;
  timeClass: string;
  points: RatingPoint[];
}

/** One series per site and time class (their ratings are not comparable), most games first. */
export function ratingSeries(games: ProgressGame[]): RatingSeries[] {
  const series = new Map<string, RatingSeries>();
  for (const g of games) {
    if (g.rating === null || !g.timeClass || (g.source !== 'chesscom' && g.source !== 'lichess')) {
      continue;
    }
    const key = `${g.source}|${g.timeClass}`;
    let s = series.get(key);
    if (!s) series.set(key, (s = { source: g.source, timeClass: g.timeClass, points: [] }));
    s.points.push({ id: g.id, at: g.playedAt, rating: g.rating });
  }
  return [...series.values()].sort(
    (a, b) => b.points.length - a.points.length || a.timeClass.localeCompare(b.timeClass),
  );
}

export const inSeries = (game: ProgressGame, series: RatingSeries) =>
  game.source === series.source && game.timeClass === series.timeClass;

/** Mean of each value and the ones before it, up to `window` values. */
export function rollingMean(values: number[], window: number): number[] {
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    if (i >= window) sum -= values[i - window]!;
    return sum / Math.min(i + 1, window);
  });
}

export interface ProgressTrend {
  series: RatingSeries;
  rating: number;
  /** Against the last rating from before the trend window; null when there is none. */
  change: number | null;
  /**
   * Mean accuracy of the series' games: the last {@link ACCURACY_WINDOW} analysed games, and the ones before,
   * with how many games each mean covers (fewer than the window while few games are analysed).
   */
  accuracy: { recent: number; games: number; before: number | null; beforeGames: number } | null;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;

export function progressTrend(games: ProgressGame[], now: Date): ProgressTrend | null {
  const series = ratingSeries(games)[0];
  if (!series) return null;
  const last = series.points.at(-1)!;
  const since = now.getTime() - PROGRESS_TREND_DAYS * 86_400_000;
  const before = series.points.filter((p) => Date.parse(p.at) < since).at(-1);
  return {
    series,
    rating: last.rating,
    change: before ? last.rating - before.rating : null,
    accuracy: accuracyTrend(games.filter((g) => inSeries(g, series))),
  };
}

/** Mean accuracy of the last {@link ACCURACY_WINDOW} analysed games, and of the ones before. */
export function accuracyTrend(games: ProgressGame[]): ProgressTrend['accuracy'] {
  const accuracies = games.flatMap((g) => (g.accuracy === null ? [] : [g.accuracy]));
  const recent = accuracies.slice(-ACCURACY_WINDOW);
  const earlier = accuracies.slice(-2 * ACCURACY_WINDOW, -ACCURACY_WINDOW);
  return recent.length
    ? {
        recent: mean(recent),
        games: recent.length,
        before: earlier.length ? mean(earlier) : null,
        beforeGames: earlier.length,
      }
    : null;
}
