import type { PuzzleTheme, PuzzleView, WeaknessKind } from '@sparring/shared';
import type { AttemptResult } from './api.js';
import type { PuzzleState } from './session.js';

export interface PuzzleResume {
  state: PuzzleState;
  tries: number;
  result?: AttemptResult;
}

export interface ParkedPuzzle {
  username: string;
  focus: string | null;
  search: { kind?: WeaknessKind; key?: string; theme?: PuzzleTheme };
  puzzle: PuzzleView;
  resume: PuzzleResume;
}

let parked: ParkedPuzzle | null = null;

/** Keeps a finished puzzle while its position is on the free board, to come back to it as it was. */
export function parkPuzzle(puzzle: ParkedPuzzle) {
  parked = puzzle;
}

export function parkedPuzzle(of?: Pick<ParkedPuzzle, 'username' | 'focus'>): ParkedPuzzle | null {
  if (!parked || (of && (parked.username !== of.username || parked.focus !== of.focus)))
    return null;
  return parked;
}

export function unparkPuzzle() {
  parked = null;
}
