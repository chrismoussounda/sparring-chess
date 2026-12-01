import type { MistakeStatus } from './games/views.js';

const DAY = 24 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const INTERVAL_DAYS = [1, 3, 7, 21];
export const FIXED_AFTER = 3;

export interface PuzzleSchedule {
  status: MistakeStatus;
  timesFixed: number;
  nextDueAt: Date;
}

/**
 * Fixed intervals until the FSRS scheduler of Phase 4 replaces them: each solve pushes the
 * puzzle further away, a failure brings it back within minutes.
 */
export function schedulePuzzle(
  state: { status: MistakeStatus; timesFixed: number },
  success: boolean,
  now: Date,
): PuzzleSchedule {
  if (!success) {
    return {
      status: state.status === 'fixed' ? 'improving' : state.status,
      timesFixed: 0,
      nextDueAt: new Date(now.getTime() + RETRY_MS),
    };
  }
  const timesFixed = state.timesFixed + 1;
  const days = INTERVAL_DAYS[Math.min(timesFixed, INTERVAL_DAYS.length) - 1]!;
  return {
    status: timesFixed >= FIXED_AFTER ? 'fixed' : 'improving',
    timesFixed,
    nextDueAt: new Date(now.getTime() + days * DAY),
  };
}
