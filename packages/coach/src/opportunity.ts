import { winPercent, type OpportunityLevel, type Score } from '@sparring/shared';
import { Chess } from 'chess.js';
import { cook, isIdeaMotif, moveFacts, puzzleLine, type Motif } from '@sparring/tactics';
import type { EngineLine } from './report.js';
import { lineToSan } from './san.js';

/**
 * Just under a mistake's swing (10): over played games most gifts of 8–10 points still carry a
 * tactic.
 */
export const MIN_OPPORTUNITY_GAIN = 8;
/** Past this the gift is an outright blunder, kept for the beginner level. */
export const MAX_OPPORTUNITY_GAIN = 30;
/** The win must show within the player's move, the reply and the player's next move. */
const CHANCE_PLIES = 3;
/** Below this Maia almost never plays the move: the gift would look fake. */
export const NATURAL_FLOOR = 0.01;
/** Chances the player finds about this often are hard enough to teach, easy enough not to frustrate. */
export const DEFAULT_FIND_TARGET = 0.6;

export interface OpportunityCandidate {
  /** The opponent's move. */
  uci: string;
  /** Engine lines after the move, the player to move, best first. */
  replies: readonly EngineLine[];
  /** Maia probability that the opponent plays the move, at its level. */
  naturalness?: number;
  /** Maia probability, at the player's level, for each reply. */
  findProbabilities?: Readonly<Record<string, number>>;
}

export interface OpportunityInput {
  /** The opponent to move. */
  fen: string;
  /** The engine's score for `fen`, the opponent's point of view. */
  bestScore: Score;
  candidates: readonly OpportunityCandidate[];
  level?: OpportunityLevel;
}

export interface Opportunity {
  uci: string;
  san: string;
  /** The reply that wins. */
  reply: string;
  replySan: string;
  line: string[];
  /** What the winning reply does, the first idea motif in the line, or `mate`. */
  theme: Motif;
  motifs: Motif[];
  /** The player's win chances, in percentage points, after the move compared with best play. */
  gain: number;
  /** The player's win chances after the move, in percent. */
  win: number;
  naturalness?: number;
  findProbability?: number;
}

/** The opponent's moves that hand the player a concrete, short win of the right size. */
export function findOpportunities(input: OpportunityInput): Opportunity[] {
  const before = 100 - winPercent(input.bestScore);
  const cap = input.level === 'beginner' ? Infinity : MAX_OPPORTUNITY_GAIN;
  const found: Opportunity[] = [];

  for (const candidate of input.candidates) {
    const best = candidate.replies[0];
    const reply = best?.moves[0];
    if (!best || !reply) continue;
    if (candidate.naturalness !== undefined && candidate.naturalness < NATURAL_FLOOR) continue;
    const win = winPercent(best.score);
    const gain = win - before;
    if (gain < MIN_OPPORTUNITY_GAIN || gain > cap) continue;
    const facts = moveFacts(input.fen, candidate.uci);
    if (!facts) continue;
    const after = afterMove(input.fen, candidate.uci);
    const chance = chanceMotifs(input.fen, candidate.uci, best.moves);
    if (!chance) continue;
    const { motifs, theme } = chance;
    const findProbability = candidate.findProbabilities?.[reply];
    found.push({
      uci: candidate.uci,
      san: facts.san,
      reply,
      replySan: lineToSan(after, [reply])[0]!,
      line: lineToSan(after, best.moves.slice(0, CHANCE_PLIES)),
      theme,
      motifs,
      gain,
      win,
      ...(candidate.naturalness !== undefined && { naturalness: candidate.naturalness }),
      ...(findProbability !== undefined && { findProbability }),
    });
  }
  return found;
}

export interface OpportunityChoice {
  /** How much each theme counts, higher for the player's weak themes; 1 when absent. */
  themeWeights?: Readonly<Partial<Record<Motif, number>>>;
  /** The find probability to aim at, raised as the player converts more chances. */
  findTarget?: number;
}

/** The chance that best fits the player: weak themes first, then a fair difficulty, then natural. */
export function pickOpportunity(
  opportunities: readonly Opportunity[],
  { themeWeights = {}, findTarget = DEFAULT_FIND_TARGET }: OpportunityChoice = {},
): Opportunity | null {
  let pick: Opportunity | null = null;
  let top = -Infinity;
  for (const o of opportunities) {
    const fit =
      o.findProbability === undefined ? 0.5 : 1 - Math.abs(o.findProbability - findTarget);
    const score = (themeWeights[o.theme] ?? 1) * fit * (0.5 + (o.naturalness ?? 0.5));
    if (score > top) [pick, top] = [o, score];
  }
  return pick;
}

/** Whether the player's move took the chance: the winning reply, or one keeping most of the gain. */
export function tookOpportunity(
  opportunity: Pick<Opportunity, 'reply' | 'gain'>,
  played: string,
  /** The player's win chances after the opponent's move and after the reply, in percent. */
  win: { offered: number; after: number },
): boolean {
  if (played === opportunity.reply) return true;
  return win.offered - win.after < opportunity.gain / 2;
}

function afterMove(fen: string, uci: string): string {
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return chess.fen();
}

/**
 * Tagged as Lichess tags a puzzle: the opponent's move sets it, the player solves it. The shortest
 * line that names an idea wins: a longer engine line runs past the gain and gets tagged by what
 * follows (a capture answered by a check reads as `defensiveMove`).
 */
function chanceMotifs(
  fen: string,
  offered: string,
  replies: readonly string[],
): { motifs: Motif[]; theme: Motif } | null {
  for (let plies = 1; plies <= Math.min(replies.length, CHANCE_PLIES); plies += 2) {
    let motifs: Motif[];
    try {
      motifs = cook(puzzleLine(fen, [offered, ...replies.slice(0, plies)]));
    } catch {
      return null;
    }
    const theme = motifs.find(isIdeaMotif) ?? (motifs.includes('mate') ? 'mate' : undefined);
    if (theme) return { motifs, theme };
  }
  return null;
}

export interface ChanceHistory {
  theme: string;
  taken: boolean;
}

/** Answered chances needed before the player's record moves the difficulty or a theme's weight. */
const MIN_ANSWERED = 5;
const MIN_THEME_ANSWERED = 3;
/** The find probability to aim at once the player takes every chance: harder ones. */
const HARDEST_FIND_TARGET = 0.4;

/**
 * Weights the themes the player misses in their own games and fails to take in sparring, and
 * lowers the find target as the player takes more chances, so the gifts get harder to see.
 */
export function chanceChoice(
  missedMotifs: readonly { motif: string; count: number }[],
  /** The player's answered chances, newest first. */
  history: readonly ChanceHistory[],
): OpportunityChoice {
  const themeWeights: Partial<Record<Motif, number>> = {};
  const most = Math.max(0, ...missedMotifs.map((m) => m.count));
  for (const { motif, count } of missedMotifs) {
    if (most > 0) themeWeights[motif as Motif] = 1 + (2 * count) / most;
  }
  const byTheme = new Map<string, { taken: number; answered: number }>();
  for (const { theme, taken } of history) {
    const t = byTheme.get(theme) ?? { taken: 0, answered: 0 };
    t.answered++;
    if (taken) t.taken++;
    byTheme.set(theme, t);
  }
  for (const [theme, { taken, answered }] of byTheme) {
    if (answered < MIN_THEME_ANSWERED) continue;
    const motif = theme as Motif;
    themeWeights[motif] = (themeWeights[motif] ?? 1) * (1.5 - taken / answered);
  }
  const recent = history.slice(0, 20);
  const rate = recent.filter((c) => c.taken).length / recent.length;
  const findTarget =
    recent.length < MIN_ANSWERED || rate <= 0.5
      ? DEFAULT_FIND_TARGET
      : DEFAULT_FIND_TARGET - ((DEFAULT_FIND_TARGET - HARDEST_FIND_TARGET) * (rate - 0.5)) / 0.5;
  return { themeWeights, findTarget };
}
