import type { PuzzleView, ReviewCountView, ReviewDueView } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export const fetchReviewDue = async () => (await apiFetch<ReviewDueView>('/review/due'))!;

export const fetchReviewCount = async () => (await apiFetch<ReviewCountView>('/review/count'))!;

export const fetchPuzzle = async (id: string) =>
  (await apiFetch<PuzzleView>(`/puzzles/${encodeURIComponent(id)}`))!;
