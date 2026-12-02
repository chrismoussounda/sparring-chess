import type { PuzzleSchedule, PuzzleSessionView, PuzzleView, WeaknessRef } from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export type AttemptResult = Pick<PuzzleSchedule, 'status' | 'timesFixed'> & { nextDueAt: string };

const focusQuery = (focus: WeaknessRef | null) =>
  focus ? { kind: focus.kind, key: focus.key } : ({} as Record<string, string>);

export const fetchNextPuzzle = (focus: WeaknessRef | null) => {
  const query = new URLSearchParams(focusQuery(focus)).toString();
  return apiFetch<PuzzleView>(`/puzzles/next${query && `?${query}`}`);
};

export const fetchSession = async (since: number, focus: WeaknessRef | null) =>
  (await apiFetch<PuzzleSessionView>(
    `/puzzles/session?${new URLSearchParams({ since: new Date(since).toISOString(), ...focusQuery(focus) })}`,
  ))!;

export const recordAttempt = async (id: string, success: boolean, timeMs: number, hints: number) =>
  (await apiFetch<AttemptResult>(`/puzzles/${id}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ success, timeMs, hints: Math.min(hints, 3) }),
  }))!;
