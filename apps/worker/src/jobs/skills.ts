import type { SkillRepo } from '@sparring/db';
import {
  CLEAN_GAME_BADGE,
  LESSONS,
  SKILL_GAME_WINDOW,
  SKILL_PUZZLE_WINDOW,
  SKILLS,
  newSkillBadges,
  skillLevel,
  type SkillKey,
} from '@sparring/shared';

const QUERIES = SKILLS.map((s) => ({
  key: s.key,
  lessonIds: LESSONS.filter((l) => l.unit === s.unit).map((l) => l.id),
  themes: s.themes,
}));

export async function rebuildSkills(repo: SkillRepo, playerId: string) {
  const evidence = await repo.evidence(playerId, QUERIES, {
    puzzles: SKILL_PUZZLE_WINDOW,
    games: SKILL_GAME_WINDOW,
  });
  const levels = SKILLS.map((skill) => ({
    key: skill.key as SkillKey,
    level: skillLevel(
      skill,
      evidence.find((e) => e.key === skill.key)!,
    ),
  }));
  await repo.saveLevels(
    playerId,
    levels.map((l) => ({ skill: l.key, level: l.level })),
  );
  const earned = new Set((await repo.badges(playerId)).map((b) => b.key));
  const badges = newSkillBadges(levels, earned);
  if (!earned.has(CLEAN_GAME_BADGE) && (await repo.cleanGame(playerId))) {
    badges.push(CLEAN_GAME_BADGE);
  }
  await repo.addBadges(playerId, badges);
  return { solid: levels.filter((l) => l.level === 3).length, badges };
}
