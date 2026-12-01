import type { Score } from '../uci/types.js';
import { winPercent } from './win.js';

export const MOVE_CLASSES = [
  'brilliant',
  'best',
  'good',
  'inaccuracy',
  'mistake',
  'blunder',
  'missed-win',
] as const;
export type MoveClass = (typeof MOVE_CLASSES)[number];

/**
 * Lichess judges a move by the drop in winning chances (-1…1): 0.1, 0.2 and 0.3, which are
 * 5, 10 and 15 points of win percentage.
 */
export const WIN_DROP = { inaccuracy: 5, mistake: 10, blunder: 15 } as const;
const WINNING = 80;
const NO_LONGER_WINNING = 60;
const BRILLIANT_MAX_DROP = 2;
const BRILLIANT_MIN_WIN = 45;
const BRILLIANT_MAX_HUMAN_PROBABILITY = 0.1;

export interface ClassifyInput {
  /** Best score before the move, from the mover's side. */
  before: Score;
  /** Score after the move, from the mover's side. */
  after: Score;
  played: string;
  best: string | null;
  /** First moves of the engine's top lines before the move, best first. */
  topMoves?: readonly string[];
  /** The move gives up material that is not won back right away. */
  sacrifice?: boolean;
  /** How likely a player of this level is to find the move (Maia), when known. */
  humanProbability?: number;
}

export interface Classification {
  class: MoveClass;
  winBefore: number;
  winAfter: number;
  /** Win percentage points lost by the move, never negative. */
  drop: number;
}

export function classifyMove(input: ClassifyInput): Classification {
  const winBefore = winPercent(input.before);
  const winAfter = winPercent(input.after);
  const drop = Math.max(0, winBefore - winAfter);
  const result = (cls: MoveClass): Classification => ({ class: cls, winBefore, winAfter, drop });

  // A drop after the engine's own move is the next search changing its mind, not the player's error.
  if (input.played !== input.best) {
    if (winBefore >= WINNING && winAfter < NO_LONGER_WINNING) return result('missed-win');
    if (drop >= WIN_DROP.blunder) return result('blunder');
    if (drop >= WIN_DROP.mistake) return result('mistake');
    if (drop >= WIN_DROP.inaccuracy) return result('inaccuracy');
  }

  const isBest = input.played === input.best || drop < 0.5;
  if (
    isBest &&
    input.sacrifice &&
    drop <= BRILLIANT_MAX_DROP &&
    winAfter >= BRILLIANT_MIN_WIN &&
    (input.humanProbability === undefined ||
      input.humanProbability <= BRILLIANT_MAX_HUMAN_PROBABILITY)
  ) {
    return result('brilliant');
  }
  if (isBest || input.topMoves?.[0] === input.played) return result('best');
  return result('good');
}

/** Classes that count as an error the coach should explain. */
export function isError(cls: MoveClass): boolean {
  return cls === 'inaccuracy' || cls === 'mistake' || cls === 'blunder' || cls === 'missed-win';
}
