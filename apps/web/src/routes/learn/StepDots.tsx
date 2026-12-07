import type { Lesson } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { stepMarks, type LessonRun } from '../../learn/run.js';

const markStyle = {
  done: 'bg-accent',
  missed: 'bg-danger',
  current: 'bg-muted',
  todo: 'bg-line',
} as const;

export function StepDots({ lesson, run }: { lesson: Lesson; run: LessonRun }) {
  const { t } = useTranslation();
  const total = lesson.steps.length;
  return (
    <div className="flex items-center gap-2 text-sm text-muted">
      <span className="shrink-0">
        {t('learn.step', { current: Math.min(run.step + 1, total), total })}
      </span>
      <ol className="flex min-w-0 flex-1 gap-1" aria-hidden>
        {stepMarks(lesson, run).map((mark, i) => (
          <li key={i} className={`h-1.5 flex-1 rounded-full ${markStyle[mark]}`} />
        ))}
      </ol>
    </div>
  );
}
