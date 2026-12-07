import { LESSONS } from './content.js';
import {
  LESSON_UNITS,
  lessonStatuses,
  nextLesson,
  tryIndexes,
  unitStatus,
  type LearnView,
  type LessonUnit,
} from './types.js';

export interface LessonRecord {
  lessonId: string;
  passed: boolean;
  best: number;
}

/** The learning path from a player's lesson records; a lesson with a record has been tried. */
export function learnView(records: readonly LessonRecord[], startUnit: LessonUnit): LearnView {
  const statuses = lessonStatuses(LESSONS, records, startUnit);
  const best = new Map(records.map((r) => [r.lessonId, r.best]));
  return {
    startUnit,
    next: nextLesson(LESSONS, statuses, startUnit),
    units: LESSON_UNITS.map((unit) => ({
      unit,
      status: unitStatus(unit, LESSONS, statuses),
      lessons: LESSONS.filter((l) => l.unit === unit).map((l) => ({
        id: l.id,
        kind: l.kind,
        status: statuses.get(l.id) ?? 'locked',
        best: best.get(l.id) ?? null,
        total: tryIndexes(l).length,
      })),
    })),
  };
}

/** The records a view was built from, so a run finished offline can be added to them. */
export const lessonRecords = (view: LearnView): LessonRecord[] =>
  view.units.flatMap((u) =>
    u.lessons.flatMap((l) =>
      l.best === null ? [] : [{ lessonId: l.id, passed: l.status === 'passed', best: l.best }],
    ),
  );

/** The path after one more run of a lesson, as the server would record it. */
export function withLessonRun(
  view: LearnView,
  lessonId: string,
  run: { right: number; passed: boolean },
): LearnView {
  const records = lessonRecords(view);
  const old = records.find((r) => r.lessonId === lessonId);
  const record = {
    lessonId,
    passed: (old?.passed ?? false) || run.passed,
    best: Math.max(old?.best ?? 0, run.right),
  };
  return learnView([...records.filter((r) => r.lessonId !== lessonId), record], view.startUnit);
}
