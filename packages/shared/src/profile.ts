import type { Side } from './chess/game.js';
import type { Phase } from './chess/structure.js';

export interface Results {
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface OpeningStats extends Results {
  name: string;
  eco: string | null;
  color: Side;
  /** Points per game, 0…1. */
  score: number;
  accuracy: number | null;
}

export interface TimeClassStats extends Results {
  timeClass: string;
  accuracy: number | null;
}

export interface MotifCount {
  motif: string;
  count: number;
}

export interface FamilyStats {
  familyId: string;
  motif: string;
  phase: Phase;
  count: number;
  games: number;
}

export const WEAKNESS_KINDS = ['idea', 'endgame', 'family', 'opening', 'time-trouble'] as const;
export type WeaknessKind = (typeof WEAKNESS_KINDS)[number];

export const TREND_DAYS = 30;
export const TREND_MIN_GAMES = 5;

/** Win percentage points lost per game in the last {@link TREND_DAYS} days and in the same span before. */
export interface WeaknessTrend {
  recent: number;
  before: number;
  games: { recent: number; before: number };
}

export interface Weakness {
  kind: WeaknessKind;
  /** The motif, family id or "color|opening name"; empty for time trouble. */
  key: string;
  /** Positions, each counted once. */
  count: number;
  /** For an idea: positions where it was missed, and where it was allowed (one position can be both). */
  missed?: number;
  allowed?: number;
  /** Positions whose puzzle is solved for good. */
  fixed: number;
  /** Win percentage points lost to it per analysed game. */
  cost: number;
  /** Null when either span has fewer than {@link TREND_MIN_GAMES} analysed games. */
  trend: WeaknessTrend | null;
}

export interface PlayerProfile {
  version: 2;
  builtAt: string;
  results: Results;
  accuracy: number | null;
  perGame: { mistakes: number; blunders: number; missedWins: number; notes: number };
  notes: { won: number; lost: number };
  openings: OpeningStats[];
  timeClasses: TimeClassStats[];
  /** Lost games by the phase of their biggest drop; `none` when no move was a mistake. */
  lossesByPhase: Record<Phase | 'none', number>;
  mistakesByPhase: Record<Phase, number>;
  timeTrouble: { mistakes: number; share: number };
  missedMotifs: MotifCount[];
  allowedMotifs: MotifCount[];
  families: FamilyStats[];
  weaknesses: Weakness[];
}
