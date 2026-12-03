import { WIN_DROP } from './eval/classify.js';
import type { MistakeStatus } from './games/views.js';
import type { RevengeOutcome } from './revenge.js';

/** A position counts as one of the player's openings once they reached it in this many games. */
export const PITFALL_MIN_GAMES = 2;
/** Plies from the start a pitfall may sit at: past the opening, games rarely meet the same position. */
export const PITFALL_MAX_PLY = 20;
/** Explorer games below this say too little about what players at a rating do. */
export const PITFALL_MIN_POSITION_GAMES = 100;
/** A move is common when this share of players at the rating chooses it. */
export const PITFALL_MIN_SHARE = 0.1;
/** Win-% points a common move must lose to be a pitfall: a mistake, as in game reviews. */
export const PITFALL_MIN_DROP = WIN_DROP.mistake;
/** Clean avoids in a row after which a pitfall no longer comes back. */
export const PITFALL_FIXED_AFTER = 2;
/** Share of automatic revenge games aimed at a pitfall when the player also has mistakes due. */
export const PITFALL_AUTO_SHARE = 0.25;

/** A common move that loses, with what it lets the opponent do. */
export interface PitfallMove {
  uci: string;
  san: string;
  /** Share of explorer games at the rating that chose it, from 0 to 1. */
  share: number;
  /** Win-% points it loses against the best move. */
  drop: number;
  allowed: string[];
  missed: string[];
}

/** Newest first: a pitfall avoided twice in a row without help is fixed. */
export function pitfallStatus(
  encounters: readonly { outcome: RevengeOutcome; helped: boolean }[],
): MistakeStatus {
  const last = encounters[0];
  if (!last) return 'new';
  if (last.outcome === 'repeated') return 'repeated';
  const clean = encounters.findIndex((e) => e.outcome === 'repeated' || e.helped);
  const streak = clean === -1 ? encounters.length : clean;
  return streak >= PITFALL_FIXED_AFTER ? 'fixed' : 'improving';
}

const PITFALL_ORDER: Record<MistakeStatus, number> = {
  new: 0,
  repeated: 1,
  improving: 2,
  fixed: 3,
};

/** The pitfall an automatic game aims at: never met first, then fallen into, then improving. */
export function pickPitfall<T extends { status: MistakeStatus; share: number }>(
  pitfalls: readonly T[],
): T | null {
  return (
    pitfalls
      .filter((p) => p.status !== 'fixed')
      .toSorted((a, b) => PITFALL_ORDER[a.status] - PITFALL_ORDER[b.status] || b.share - a.share)
      .at(0) ?? null
  );
}

/**
 * Whether an automatic revenge game aims at a pitfall rather than an own mistake: always when no
 * mistake is due, else now and then, so prevention does not crowd out the player's real mistakes.
 */
export function automaticPitfall(
  options: { mistakeDue: boolean; pitfall: boolean },
  random: () => number = Math.random,
): boolean {
  if (!options.pitfall) return false;
  return !options.mistakeDue || random() < PITFALL_AUTO_SHARE;
}
