import type { PuzzleSchedule, PuzzleSessionView, PuzzleView } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export type AttemptResult = Omit<PuzzleSchedule, 'nextDueAt'> & { nextDueAt: string };

export const fetchNextPuzzle = () => apiFetch<PuzzleView>('/puzzles/next');

export const fetchSession = async (since: number) =>
  (await apiFetch<PuzzleSessionView>(
    `/puzzles/session?since=${encodeURIComponent(new Date(since).toISOString())}`,
  ))!;

export const recordAttempt = async (id: string, success: boolean, timeMs: number, hints: number) =>
  (await apiFetch<AttemptResult>(`/puzzles/${id}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ success, timeMs, hints: Math.min(hints, 3) }),
  }))!;
