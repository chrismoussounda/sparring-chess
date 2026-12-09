import { describe, expect, it } from 'vitest';
import { LESSONS } from './lessons/content.js';
import { isPuzzleTheme } from './lichessPuzzles.js';
import { newSkillBadges, skillBadge, skillLevel, SKILLS, type SkillEvidence } from './skills.js';

const evidence = (over: Partial<SkillEvidence> = {}): SkillEvidence => ({
  lessons: { passed: 0, total: 3 },
  puzzles: { solved: 0, tried: 0 },
  mistakes: 0,
  ...over,
});
const fork = { themes: ['fork'] as const };
const rules = { themes: [] as const };

describe('SKILLS', () => {
  it('has unique keys, Lichess themes and a lesson in every unit', () => {
    expect(new Set(SKILLS.map((s) => s.key)).size).toBe(SKILLS.length);
    for (const skill of SKILLS) {
      expect(skill.themes.every(isPuzzleTheme)).toBe(true);
      expect(LESSONS.some((l) => l.unit === skill.unit)).toBe(true);
    }
  });
});

describe('skillLevel', () => {
  it('is not started without a lesson or a puzzle', () => {
    expect(skillLevel(fork, evidence())).toBe(0);
  });

  it('starts with one lesson or one puzzle', () => {
    expect(skillLevel(fork, evidence({ lessons: { passed: 1, total: 3 } }))).toBe(1);
    expect(skillLevel(fork, evidence({ puzzles: { solved: 1, tried: 4 } }))).toBe(1);
  });

  it('is in progress once the unit is passed or puzzles go well', () => {
    expect(skillLevel(fork, evidence({ lessons: { passed: 3, total: 3 } }))).toBe(2);
    expect(skillLevel(fork, evidence({ puzzles: { solved: 5, tried: 8 } }))).toBe(2);
    expect(skillLevel(fork, evidence({ puzzles: { solved: 5, tried: 9 } }))).toBe(1);
  });

  it('is solid with the unit and puzzles, or many puzzles alone', () => {
    const withUnit = (solved: number, tried: number) =>
      skillLevel(fork, evidence({ lessons: { passed: 3, total: 3 }, puzzles: { solved, tried } }));
    expect(withUnit(10, 14)).toBe(3);
    expect(withUnit(10, 15)).toBe(2);
    expect(skillLevel(fork, evidence({ puzzles: { solved: 15, tried: 20 } }))).toBe(3);
  });

  it('needs only the unit when the skill has no puzzles', () => {
    expect(skillLevel(rules, evidence({ lessons: { passed: 3, total: 3 } }))).toBe(3);
    expect(skillLevel(rules, evidence({ lessons: { passed: 2, total: 3 } }))).toBe(1);
  });

  it('stays in progress while the same mistake keeps coming in games', () => {
    const solid = evidence({
      lessons: { passed: 3, total: 3 },
      puzzles: { solved: 12, tried: 14 },
    });
    expect(skillLevel(fork, { ...solid, mistakes: 1 })).toBe(3);
    expect(skillLevel(fork, { ...solid, mistakes: 2 })).toBe(2);
  });
});

describe('newSkillBadges', () => {
  it('gives a badge once, for solid skills only', () => {
    const levels = [
      { key: 'forks', level: 3 },
      { key: 'pins', level: 2 },
      { key: 'pieces', level: 3 },
    ] as const;
    expect(newSkillBadges(levels, new Set())).toEqual(['skill:forks', 'skill:pieces']);
    expect(newSkillBadges(levels, new Set([skillBadge('forks')]))).toEqual(['skill:pieces']);
  });
});
