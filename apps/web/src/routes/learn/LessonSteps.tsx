import { pickLanguage, type Lesson } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { card, eyebrow } from '../../components/ui.js';
import { stepMarks, type LessonRun } from '../../learn/run.js';

/** Steps ahead show only their kind, so the list never gives the lesson away. */
export function LessonSteps({ lesson, run }: { lesson: Lesson; run: LessonRun }) {
  const { t, i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  const marks = stepMarks(lesson, run);
  return (
    <section className={`${card} hidden md:flex`} aria-labelledby="lesson-steps">
      <h2 id="lesson-steps" className={eyebrow}>
        {t('learn.steps.title')}
      </h2>
      <ol className="flex flex-col gap-1 text-sm">
        {lesson.steps.map((step, index) => {
          const mark = marks[index]!;
          const own = mark === 'todo' ? undefined : step.text?.[language];
          const label =
            own ?? (step.kind === 'try' ? t(`learn.goals.${step.goal}`) : t('learn.steps.show'));
          const status =
            step.kind === 'try' && (mark === 'done' || mark === 'missed') ? mark : null;
          return (
            <li
              key={index}
              aria-current={mark === 'current' ? 'step' : undefined}
              className={`flex items-baseline gap-3 rounded-xl px-3 py-2 ${
                mark === 'current' ? 'bg-soft' : ''
              }`}
            >
              <span className="w-4 shrink-0 text-muted tabular-nums">{index + 1}</span>
              <span className={`line-clamp-2 flex-1 ${mark === 'todo' ? 'text-muted' : ''}`}>
                {label}
              </span>
              {status && (
                <span
                  className={`shrink-0 text-xs font-semibold ${
                    status === 'done' ? 'text-accent' : 'text-danger'
                  }`}
                >
                  {t(`learn.steps.${status}`)}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
