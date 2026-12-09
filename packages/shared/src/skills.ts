import type { LessonUnit } from './lessons/types.js';
import type { PuzzleTheme } from './lichessPuzzles.js';
import type { PlayEstimate } from './playRating.js';

export const SKILL_GROUPS = ['basics', 'mates', 'tactics', 'endgames', 'openings'] as const;
export type SkillGroup = (typeof SKILL_GROUPS)[number];

export interface SkillDef {
  key: string;
  group: SkillGroup;
  unit: LessonUnit;
  /** Lichess themes, which are also the motif tags of the player's own mistakes. */
  themes: readonly PuzzleTheme[];
}

export const SKILLS = [
  { key: 'pieces', group: 'basics', unit: 'pieces', themes: [] },
  { key: 'checkmate', group: 'mates', unit: 'checkmate', themes: ['mateIn1'] },
  {
    key: 'mate-patterns',
    group: 'mates',
    unit: 'mate-patterns',
    themes: ['backRankMate', 'mateIn2'],
  },
  { key: 'hanging', group: 'tactics', unit: 'hanging', themes: ['hangingPiece'] },
  { key: 'forks', group: 'tactics', unit: 'forks', themes: ['fork'] },
  { key: 'pins', group: 'tactics', unit: 'pins', themes: ['pin'] },
  { key: 'skewers', group: 'tactics', unit: 'skewers', themes: ['skewer'] },
  { key: 'endgames', group: 'endgames', unit: 'endgames', themes: ['promotion', 'pawnEndgame'] },
  { key: 'openings', group: 'openings', unit: 'openings', themes: [] },
] as const satisfies readonly SkillDef[];
export type SkillKey = (typeof SKILLS)[number]['key'];

/** 0 not started, 1 started, 2 in progress, 3 solid (earns the skill's badge). */
export type SkillLevel = 0 | 1 | 2 | 3;

/** Puzzle results count over this many latest attempts of the skill's themes. */
export const SKILL_PUZZLE_WINDOW = 20;
/** Game mistakes count over this many latest analysed games. */
export const SKILL_GAME_WINDOW = 10;
const STARTED_PUZZLES = 5;
const STARTED_RATE = 0.6;
const SOLID_PUZZLES = 10;
const SOLID_RATE = 0.7;
/** Solving this many keeps a skill solid without its lessons, for players who never took them. */
const PUZZLES_INSTEAD_OF_LESSONS = 15;
/** This many mistakes of the skill's motifs in the latest games keep it from being solid. */
const MISTAKES_CAP = 2;

export interface SkillEvidence {
  lessons: { passed: number; total: number };
  puzzles: { solved: number; tried: number };
  mistakes: number;
}

export function skillLevel(skill: Pick<SkillDef, 'themes'>, evidence: SkillEvidence): SkillLevel {
  const { lessons, puzzles } = evidence;
  const unitDone = lessons.total > 0 && lessons.passed >= lessons.total;
  const rate = puzzles.tried > 0 ? puzzles.solved / puzzles.tried : 0;
  const puzzlesSolid =
    skill.themes.length === 0 || (puzzles.solved >= SOLID_PUZZLES && rate >= SOLID_RATE);
  const enoughWork = unitDone || puzzles.solved >= PUZZLES_INSTEAD_OF_LESSONS;
  if (enoughWork && puzzlesSolid && evidence.mistakes < MISTAKES_CAP) return 3;
  if (unitDone || (puzzles.solved >= STARTED_PUZZLES && rate >= STARTED_RATE)) return 2;
  return lessons.passed > 0 || puzzles.solved > 0 ? 1 : 0;
}

export const skillBadge = (key: SkillKey) => `skill:${key}`;

/** Badges for skills that just became solid; a badge once earned stays. */
export function newSkillBadges(
  levels: readonly { key: SkillKey; level: SkillLevel }[],
  earned: ReadonlySet<string>,
): string[] {
  return levels
    .filter((s) => s.level === 3 && !earned.has(skillBadge(s.key)))
    .map((s) => skillBadge(s.key));
}

export interface SkillView {
  key: SkillKey;
  group: SkillGroup;
  level: SkillLevel;
}

export interface SkillsResponse {
  skills: SkillView[];
  /** From games against the engine; null before the first one. */
  estimate: PlayEstimate | null;
}

export interface BadgeView {
  key: string;
  earnedAt: string;
}

export interface BadgesResponse {
  badges: BadgeView[];
}
