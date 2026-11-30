import type { HintLevel } from '../engine/hints.js';

export interface HintCounter {
  gameId: string | null;
  ply: number;
  level: HintLevel;
  used: number;
}

export const initialHints: HintCounter = { gameId: null, ply: 0, level: 0, used: 0 };

/** The counter as it applies to this game and position: a new game resets it, a new move resets the level. */
export function hintsAt(counter: HintCounter, gameId: string, ply: number): HintCounter {
  if (counter.gameId !== gameId) return { gameId, ply, level: 0, used: 0 };
  return counter.ply === ply ? counter : { ...counter, ply, level: 0 };
}

export function nextHint(counter: HintCounter, gameId: string, ply: number): HintCounter {
  const current = hintsAt(counter, gameId, ply);
  if (current.level === 3) return current;
  return { ...current, level: (current.level + 1) as HintLevel, used: current.used + 1 };
}
