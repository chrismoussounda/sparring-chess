import { z } from 'zod';

export const REVIEW_SOURCES = [
  'lesson',
  'mistake',
  'chance',
  'lichess',
  'endgame',
  'opening',
  'camp',
] as const;
export type ReviewSource = (typeof REVIEW_SOURCES)[number];

/** Solved on the puzzles board; the other sources open their own trainer. */
export const isPuzzleSource = (source: ReviewSource) =>
  source === 'mistake' || source === 'chance' || source === 'lichess';

export interface ReviewItem {
  source: ReviewSource;
  id: string;
  fen: string;
  dueAt: string;
  /** For a lesson position, an endgame lesson or an opening move: where it is trained. */
  lessonId?: string;
  color?: 'white' | 'black';
}

export interface ReviewDueView {
  items: ReviewItem[];
}

export interface ReviewCountView {
  count: number;
}

export const REVIEW_PAGE = 20;

export const reviewDueQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(REVIEW_PAGE),
});
