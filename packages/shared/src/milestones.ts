import type { PuzzleRating } from './lichessPuzzles.js';
import type { SkillKey } from './skills.js';

export const FIRST_MATE_BADGE = 'first-mate';
export const CLEAN_GAME_BADGE = 'clean-game';
export const PUZZLE_MILESTONES = [
  600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2400,
] as const;
const WIN_STEP = 100;
// Lichess shows a rating as provisional above this deviation; it takes about ten rated puzzles.
export const SETTLED_PUZZLE_DEVIATION = 110;

export interface EndedGameFacts {
  won: boolean;
  reason: string;
  /** The engine's rating; null when it played at full strength or as a person. */
  engineRating: number | null;
}

/** Badges a finished game against the engine may earn; the badges table keeps the first only. */
export function gameMilestones(game: EndedGameFacts): string[] {
  if (!game.won) return [];
  return [
    ...(game.reason === 'checkmate' ? [FIRST_MATE_BADGE] : []),
    ...(game.engineRating === null
      ? []
      : [`win:${Math.floor(game.engineRating / WIN_STEP) * WIN_STEP}`]),
  ];
}

export const puzzleMilestones = ({
  rating,
  deviation,
}: Pick<PuzzleRating, 'rating' | 'deviation'>): string[] =>
  deviation > SETTLED_PUZZLE_DEVIATION
    ? []
    : PUZZLE_MILESTONES.filter((t) => rating >= t).map((t) => `puzzle:${t}`);

/** Keeps only the highest puzzle badge, so a rating that settles high does not announce each step. */
export function withTopPuzzleBadge<T extends { key: string }>(badges: readonly T[]): T[] {
  const value = (b: T) => {
    const parts = badgeParts(b.key);
    return parts?.kind === 'puzzle' ? parts.value : null;
  };
  const top = Math.max(...badges.map((b) => value(b) ?? -Infinity));
  return badges.filter((b) => {
    const v = value(b);
    return v === null || v === top;
  });
}

export type BadgeParts =
  | { kind: 'skill'; skill: SkillKey }
  | { kind: 'win' | 'puzzle'; value: number }
  | { kind: 'first-mate' | 'clean-game' };

export function badgeParts(key: string): BadgeParts | null {
  if (key === FIRST_MATE_BADGE || key === CLEAN_GAME_BADGE) return { kind: key };
  const [kind, rest] = key.split(':');
  if (kind === 'skill' && rest) return { kind, skill: rest as SkillKey };
  const value = Number(rest);
  if ((kind === 'win' || kind === 'puzzle') && Number.isInteger(value)) return { kind, value };
  return null;
}
