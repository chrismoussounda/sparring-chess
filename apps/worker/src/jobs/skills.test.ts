import type { SkillEvidenceRow, SkillQuery, SkillRepo } from '@sparring/db';
import { LESSONS, SKILLS } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { rebuildSkills } from './skills.js';

function memoryRepo(evidence: (q: SkillQuery) => Omit<SkillEvidenceRow, 'key'>, clean = false) {
  const levels = new Map<string, number>();
  const earned = new Map<string, Date>();
  const asked: SkillQuery[] = [];
  const repo: SkillRepo = {
    evidence: async (_playerId, skills) => {
      asked.push(...skills);
      return skills.map((q) => ({ key: q.key, ...evidence(q) }));
    },
    levels: async () => [...levels].map(([skill, level]) => ({ skill, level })),
    saveLevels: async (_playerId, rows) => {
      for (const r of rows) levels.set(r.skill, r.level);
    },
    badges: async () => [...earned].map(([key, earnedAt]) => ({ key, earnedAt })),
    addBadges: async (_playerId, keys) => {
      const added = keys
        .filter((k) => !earned.has(k))
        .map((key) => ({ key, earnedAt: new Date() }));
      for (const b of added) earned.set(b.key, b.earnedAt);
      return added;
    },
    cleanGame: async () => clean,
    playRating: async () => ({ play: null, puzzle: null }),
    updatePlayRating: async () => {
      throw new Error('not used');
    },
  };
  return { repo, levels, earned, asked };
}

const none = { lessons: { passed: 0, total: 2 }, puzzles: { solved: 0, tried: 0 }, mistakes: 0 };

describe('rebuildSkills', () => {
  it('asks for each skill with its unit lessons and themes', async () => {
    const { repo, asked } = memoryRepo(() => none);
    await rebuildSkills(repo, 'p');
    expect(asked.map((q) => q.key)).toEqual(SKILLS.map((s) => s.key));
    const forks = asked.find((q) => q.key === 'forks')!;
    expect(forks.lessonIds).toEqual(LESSONS.filter((l) => l.unit === 'forks').map((l) => l.id));
    expect(forks.themes).toEqual(['fork']);
  });

  it('saves every level and awards a badge once per solid skill', async () => {
    const { repo, levels, earned } = memoryRepo((q) =>
      q.key === 'pieces' ? { ...none, lessons: { passed: 2, total: 2 } } : none,
    );
    expect(await rebuildSkills(repo, 'p')).toEqual({ solid: 1, badges: ['skill:pieces'] });
    expect(levels.size).toBe(SKILLS.length);
    expect(levels.get('pieces')).toBe(3);
    expect(levels.get('forks')).toBe(0);
    expect(await rebuildSkills(repo, 'p')).toEqual({ solid: 1, badges: [] });
    expect([...earned.keys()]).toEqual(['skill:pieces']);
  });

  it('awards the clean game badge once', async () => {
    const { repo, earned } = memoryRepo(() => none, true);
    expect((await rebuildSkills(repo, 'p')).badges).toEqual(['clean-game']);
    expect((await rebuildSkills(repo, 'p')).badges).toEqual([]);
    expect([...earned.keys()]).toEqual(['clean-game']);
  });
});
