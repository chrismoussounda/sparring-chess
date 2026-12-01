import type { PuzzleSchedule, PuzzleView } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export type AttemptResult = Omit<PuzzleSchedule, 'nextDueAt'> & { nextDueAt: string };

export const fetchNextPuzzle = () => apiFetch<PuzzleView>('/puzzles/next');

export const recordAttempt = async (id: string, success: boolean, timeMs: number, hints: number) =>
  (await apiFetch<AttemptResult>(`/puzzles/${id}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ success, timeMs, hints: Math.min(hints, 3) }),
  }))!;
