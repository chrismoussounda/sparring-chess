import type { PlayEstimate } from './playRating.js';
import type { SkillKey, SkillLevel } from './skills.js';

/** The rules, mates, hanging pieces, forks and the basic endgames: what online games punish first. */
export const ONLINE_CORE_SKILLS = [
  'pieces',
  'checkmate',
  'mate-patterns',
  'hanging',
  'forks',
  'endgames',
] as const satisfies readonly SkillKey[];

// About eight games against the engine from a puzzle-seeded start.
export const STABLE_ESTIMATE_DEVIATION = 120;
/** A dismissed suggestion comes back after this many more counted games. */
export const READINESS_RETURN_GAMES = 10;

export interface ReadinessResponse {
  ready: boolean;
  /** Core skills not solid yet, in map order. */
  missing: SkillKey[];
  solid: number;
  total: number;
  stable: boolean;
  games: number;
}

export function onlineReadiness(
  levels: readonly { key: SkillKey; level: SkillLevel }[],
  estimate: PlayEstimate | null,
): ReadinessResponse {
  const solid = new Set(levels.filter((s) => s.level === 3).map((s) => s.key));
  const missing = ONLINE_CORE_SKILLS.filter((key) => !solid.has(key));
  const stable = !!estimate && estimate.deviation <= STABLE_ESTIMATE_DEVIATION;
  return {
    ready: missing.length === 0 && stable,
    missing,
    solid: ONLINE_CORE_SKILLS.length - missing.length,
    total: ONLINE_CORE_SKILLS.length,
    stable,
    games: estimate?.games ?? 0,
  };
}

export interface ReadinessDismissal {
  solid: number;
  games: number;
}

/** Shown when ready, unless dismissed with no progress since. */
export const showReadiness = (
  readiness: ReadinessResponse,
  dismissed: ReadinessDismissal | null,
): boolean =>
  readiness.ready &&
  (!dismissed ||
    readiness.solid > dismissed.solid ||
    readiness.games >= dismissed.games + READINESS_RETURN_GAMES);
