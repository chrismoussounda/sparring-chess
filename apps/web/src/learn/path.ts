import type { LearnUnitView, LearnView, LessonUnit } from '@sparring/shared';

/** The unit to open first: the one holding the suggested lesson, else the first open one. */
export function focusUnit(view: LearnView): LessonUnit {
  const withNext = view.units.find((u) => u.lessons.some((l) => l.id === view.next));
  const open = view.units.find((u) => u.status === 'open');
  return (withNext ?? open ?? view.units.at(-1) ?? { unit: view.startUnit }).unit;
}

export const unitPassedCount = (unit: LearnUnitView) =>
  unit.lessons.filter((l) => l.status === 'passed').length;

export function findLesson(view: LearnView, id: string) {
  for (const unit of view.units) {
    const lesson = unit.lessons.find((l) => l.id === id);
    if (lesson) return { unit: unit.unit, lesson };
  }
  return null;
}
