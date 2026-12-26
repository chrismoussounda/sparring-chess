import { validateFen } from 'chess.js';
import { z } from 'zod';

/** The rating groups the Lichess explorer accepts: each one starts at its value. */
export const RATING_BUCKETS = [0, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500] as const;
export type RatingBucket = (typeof RATING_BUCKETS)[number];

export const EXPLORER_SPEEDS = [
  'ultraBullet',
  'bullet',
  'blitz',
  'rapid',
  'classical',
  'correspondence',
] as const;
export type ExplorerSpeed = (typeof EXPLORER_SPEEDS)[number];
export const DEFAULT_SPEEDS: readonly ExplorerSpeed[] = ['blitz', 'rapid', 'classical'];

export function ratingBucket(rating: number): RatingBucket {
  let bucket: RatingBucket = 0;
  for (const value of RATING_BUCKETS) if (rating >= value) bucket = value;
  return bucket;
}

const fenSchema = z.string().refine((fen) => validateFen(fen).ok, 'invalid FEN');

const speedsSchema = z
  .string()
  .transform((value) => [...new Set(value.split(','))])
  .pipe(z.array(z.enum(EXPLORER_SPEEDS)).min(1));

export const lichessExplorerQuerySchema = z.object({
  fen: fenSchema,
  rating: z.coerce.number().int().min(0).max(4000).optional(),
  speeds: speedsSchema.optional(),
});
export type LichessExplorerQuery = z.infer<typeof lichessExplorerQuerySchema>;

export const mastersExplorerQuerySchema = z.object({ fen: fenSchema });

export const playerExplorerQuerySchema = z.object({
  fen: fenSchema,
  player: z.string().min(1),
  color: z.enum(['white', 'black']).optional(),
});

export interface ExplorerOpening {
  eco: string;
  name: string;
}

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating: number | null;
  opening: ExplorerOpening | null;
}

/** Results count White wins, draws and Black wins, whatever side the player had. */
export interface ExplorerPosition {
  white: number;
  draws: number;
  black: number;
  moves: ExplorerMove[];
  opening: ExplorerOpening | null;
}

export const gamesIn = (stats: { white: number; draws: number; black: number }) =>
  stats.white + stats.draws + stats.black;

/** The Lichess account the desktop app's explorer uses; `username` is null until one is connected. */
export interface LichessConnectionView {
  username: string | null;
  /** A sign-in was started and can still be finished in the browser. */
  pending: boolean;
}
