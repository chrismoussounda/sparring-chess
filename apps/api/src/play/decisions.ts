import type { TimeControl } from '@sparring/shared';

/** Longest real search; the rest of the thinking time is waited out so the server stays free. */
export const MAX_SEARCH_MS = 1500;
/** Shortest search, once a chance search has used up the thinking time. */
export const MIN_SEARCH_MS = 50;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export interface ThinkTimeInput {
  timeControl: TimeControl;
  remainingMs: number | null;
  ply: number;
  random: () => number;
}

/** How long the engine appears to think, shaped like a human: quick in the opening, using a share of the clock later. */
export function engineThinkTime({ timeControl, remainingMs, ply, random }: ThinkTimeInput): number {
  const jitter = 0.6 + random() * 0.8;
  const phase = ply < 10 ? 0.35 : ply < 20 ? 0.7 : 1;

  if (!timeControl || remainingMs === null) {
    return Math.round(clamp(1500 * phase * jitter, 400, 2500));
  }
  const share = remainingMs / 35 + timeControl.incrementMs * 0.8;
  return Math.round(clamp(share * phase * jitter, Math.min(250, remainingMs / 8), remainingMs / 8));
}

/** The engine accepts a draw when it is losing, or late in a level game. */
export function engineAcceptsDraw(engineCp: number, gamePlies: number): boolean {
  return engineCp <= -200 || (gamePlies >= 30 && engineCp <= 20);
}
