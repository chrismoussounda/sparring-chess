import type { AnalysisLine } from '../uci/types.js';
import { scoreToCp } from '../uci/score.js';
import type { GameOver } from './protocol.js';
import { MIN_RATING } from './strength.js';
import type { TimeControl } from './time-control.js';

/** Stockfish's own strength limit covers this range; below it the bot picks among weak moves. */
export const MIN_UCI_ELO = 1320;
export const MAX_UCI_ELO = 3190;

/** Longest search; the rest of the thinking time is waited out so the engine stays free. */
export const MAX_SEARCH_MS = 1500;
/** Shortest search, once a chance search has used up the thinking time. */
export const MIN_SEARCH_MS = 50;
/** Usual opening think time, even in long games: a person rarely spends more on those moves. */
export const OPENING_THINK_MS = 2000;

const lerp = (from: number, to: number, t: number) => from + (to - from) * t;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Starting values; to be calibrated with bot-vs-bot games. */
export function weakPlayParams(elo: number) {
  const t = clamp((elo - MIN_RATING) / (MIN_UCI_ELO - MIN_RATING), 0, 1);
  return {
    depth: Math.round(lerp(1, 8, t)),
    multiPv: 6,
    temperatureCp: lerp(250, 40, t),
    blunderRate: lerp(0.15, 0.02, t),
  };
}

export function pickWeakMove(
  lines: readonly AnalysisLine[],
  elo: number,
  random: () => number = Math.random,
): string | null {
  const candidates = lines.filter((l) => l.pv[0]);
  if (candidates.length === 0) return null;
  const { temperatureCp, blunderRate } = weakPlayParams(elo);

  if (candidates.length > 2 && random() < blunderRate) {
    const worst = candidates.slice(Math.ceil(candidates.length / 2));
    return worst[Math.floor(random() * worst.length)]?.pv[0] ?? null;
  }

  const best = Math.max(...candidates.map((l) => scoreToCp(l.score)));
  const weights = candidates.map((l) => Math.exp((scoreToCp(l.score) - best) / temperatureCp));
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = random() * total;
  for (const [i, line] of candidates.entries()) {
    roll -= weights[i] ?? 0;
    if (roll <= 0) return line.pv[0] ?? null;
  }
  return candidates.at(-1)?.pv[0] ?? null;
}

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
  const usual = ply < 10 ? Math.min(share * phase, OPENING_THINK_MS) : share * phase;
  return Math.round(clamp(usual * jitter, Math.min(250, remainingMs / 8), remainingMs / 8));
}

/** The engine accepts a draw when it is losing, or late in a level game. */
export function engineAcceptsDraw(engineCp: number, gamePlies: number): boolean {
  return engineCp <= -200 || (gamePlies >= 30 && engineCp <= 20);
}

export function playerResult(over: GameOver, color: 'white' | 'black'): 'win' | 'draw' | 'loss' {
  if (over.result === '1/2-1/2') return 'draw';
  return (over.result === '1-0') === (color === 'white') ? 'win' : 'loss';
}
