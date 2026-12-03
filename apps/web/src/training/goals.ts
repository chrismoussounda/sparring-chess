import type { GoalView } from '@sparring/shared';
import type { TFunction } from 'i18next';

export function goalText(t: TFunction, goal: Pick<GoalView, 'kind' | 'target' | 'timeClass'>) {
  return t(`goals.kinds.${goal.kind}`, {
    count: goal.target,
    timeClass: goal.timeClass ? t(`timeClasses.${goal.timeClass}`) : '',
  });
}

/** How far along the bar is: a rating goal starts from the rating it was set at. */
export function goalShare(goal: GoalView) {
  if (goal.achievedAt) return 1;
  if (goal.current === null) return 0;
  const from = goal.kind === 'rating' ? (goal.start ?? goal.current) : 0;
  const span = goal.target - from;
  return span <= 0 ? 1 : Math.min(1, Math.max(0, (goal.current - from) / span));
}
