import type {
  BadgeView,
  PuzzleSchedule,
  PuzzleSessionView,
  PuzzleTheme,
  PuzzleView,
  WeaknessRef,
} from '@sparring/shared';
import { apiFetch } from '../players/api.js';

export type AttemptResult = Pick<PuzzleSchedule, 'status' | 'timesFixed'> & {
  /** Null when the puzzle does not come back. */
  nextDueAt: string | null;
  /** The puzzle rating before and after a Lichess puzzle. */
  rating?: { before: number; after: number };
  badges?: BadgeView[];
};

/** What the player trains: everything, one weakness, or Lichess puzzles of one theme. */
export interface PuzzleFilter {
  focus: WeaknessRef | null;
  theme: PuzzleTheme | null;
}

const filterQuery = ({ focus, theme }: PuzzleFilter): Record<string, string> =>
  theme ? { theme } : focus ? { kind: focus.kind, key: focus.key } : {};

export const fetchNextPuzzle = (filter: PuzzleFilter) => {
  const query = new URLSearchParams(filterQuery(filter)).toString();
  return apiFetch<PuzzleView>(`/puzzles/next${query && `?${query}`}`);
};

export const fetchSession = async (since: number, filter: PuzzleFilter) =>
  (await apiFetch<PuzzleSessionView>(
    `/puzzles/session?${new URLSearchParams({ since: new Date(since).toISOString(), ...filterQuery(filter) })}`,
  ))!;

export const recordAttempt = async (id: string, success: boolean, timeMs: number, hints: number) =>
  (await apiFetch<AttemptResult>(`/puzzles/${id}/attempt`, {
    method: 'POST',
    body: JSON.stringify({ success, timeMs, hints: Math.min(hints, 3) }),
  }))!;
