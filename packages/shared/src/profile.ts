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

export type WeaknessKind = 'allowed' | 'missed' | 'endgame' | 'family' | 'opening' | 'time-trouble';

export interface Weakness {
  kind: WeaknessKind;
  /** The motif, family id or "color|opening name"; empty for time trouble. */
  key: string;
  count: number;
  /** Win percentage points lost to it per analysed game. */
  cost: number;
}

export interface PlayerProfile {
  version: 1;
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
