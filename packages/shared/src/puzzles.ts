import { WIN_DROP } from './eval/classify.js';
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
 * puzzle further away, a failure brings it back within minutes, and a solve with hints comes
 * back the next day without counting towards fixing the mistake.
 */
export function schedulePuzzle(
  state: { status: MistakeStatus; timesFixed: number },
  success: boolean,
  now: Date,
  hints = 0,
): PuzzleSchedule {
  if (success && hints > 0) {
    return {
      status: state.status === 'fixed' ? 'improving' : state.status,
      timesFixed: state.timesFixed,
      nextDueAt: new Date(now.getTime() + DAY),
    };
  }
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

export const PUZZLE_GOALS = ['mate', 'material', 'win', 'advantage', 'equality', 'defend'] as const;
export type PuzzleGoal = (typeof PUZZLE_GOALS)[number];

export interface PuzzleMove {
  uci: string;
  /** The player's win chance in percent after this move, from the engine's lines. */
  win: number;
}

export interface PuzzleData {
  /** Odd length: the player plays the even indexes. */
  line: string[];
  /** The engine's candidate moves at each of the player's turns in `line`, best first. */
  steps: PuzzleMove[][];
  goal: PuzzleGoal;
  mateIn?: number;
  /** Even the best move left the player losing. */
  lost: boolean;
  /** The game move was as good as the best one at this depth: nothing to train. */
  skip: boolean;
}

export type MoveVerdict = 'best' | 'good' | 'wrong' | 'unknown';

/** Like Lichess "Learn from your mistakes", a move that keeps the result counts: within the inaccuracy threshold of the best. */
export const keepsResult = (best: number, win: number) => win > best - WIN_DROP.inaccuracy;

/**
 * Judges a move against the engine's candidates. Moves missing from a full multipv list score
 * below its last line, so they are wrong once that line is already too weak; otherwise only a
 * live evaluation can tell (`unknown`).
 */
export function judgeMove(
  step: readonly PuzzleMove[],
  uci: string,
  legalMoves: number,
): MoveVerdict {
  const [best, ...rest] = step;
  if (!best) return 'unknown';
  if (uci === best.uci) return 'best';
  const known = rest.find((m) => m.uci === uci);
  if (known) return keepsResult(best.win, known.win) ? 'good' : 'wrong';
  const last = step[step.length - 1]!;
  if (step.length >= legalMoves || !keepsResult(best.win, last.win)) return 'wrong';
  return 'unknown';
}

export const SESSION_SIZE = 10;
/** Like Lichess's puzzle session, a session left alone for an hour is over. */
export const SESSION_IDLE_MS = 60 * 60 * 1000;

export interface SessionTotals {
  puzzles: number;
  firstTry: number;
  withHints: number;
  failed: number;
  /** Puzzles failed earlier in the session and solved when they came back. */
  solvedLater: number;
  fixed: number;
  timeMs: number;
}

/** Each puzzle counts once, by its first attempt of the session; attempts are oldest first. */
export function sessionTotals(
  attempts: readonly {
    puzzleId: string;
    success: boolean;
    hints: number;
    timeMs: number;
    status: MistakeStatus;
  }[],
): SessionTotals {
  const totals: SessionTotals = {
    puzzles: 0,
    firstTry: 0,
    withHints: 0,
    failed: 0,
    solvedLater: 0,
    fixed: 0,
    timeMs: 0,
  };
  const first = new Map<string, boolean>();
  for (const attempt of attempts) {
    totals.timeMs += attempt.timeMs;
    const seen = first.get(attempt.puzzleId);
    if (seen === undefined) {
      first.set(attempt.puzzleId, attempt.success);
      totals.puzzles++;
      if (!attempt.success) totals.failed++;
      else if (attempt.hints > 0) totals.withHints++;
      else totals.firstTry++;
      if (attempt.status === 'fixed') totals.fixed++;
    } else if (!seen && attempt.success) {
      first.set(attempt.puzzleId, true);
      totals.solvedLater++;
    }
  }
  return totals;
}
