import type { GoalView } from '@sparring/shared';
import type { TFunction } from 'i18next';
import { motifName } from '../i18n/motifs.js';

type GoalWords = Pick<GoalView, 'kind' | 'timeClass' | 'theme'>;

export const goalWords = (t: TFunction, goal: GoalWords) => ({
  timeClass: goal.timeClass ? t(`timeClasses.${goal.timeClass}`) : '',
  theme: goal.theme ? motifName(t, goal.theme) : '',
});

export function goalText(t: TFunction, goal: GoalWords & Pick<GoalView, 'target'>) {
  return t(`goals.kinds.${goal.kind}`, { count: goal.target, ...goalWords(t, goal) });
}

/** How far along the bar is: a rating or level goal starts from where it was set. */
export function goalShare(goal: GoalView) {
  if (goal.achievedAt) return 1;
  if (goal.current === null) return 0;
  const from =
    goal.kind === 'rating' || goal.kind === 'adaptive-level' ? (goal.start ?? goal.current) : 0;
  const span = goal.target - from;
  return span <= 0 ? 1 : Math.min(1, Math.max(0, (goal.current - from) / span));
}
