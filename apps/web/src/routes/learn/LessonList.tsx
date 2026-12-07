import { lessonById, pickLanguage, type LearnUnitView } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

const chipStyle = {
  passed: 'bg-accent text-accent-ink',
  open: 'bg-soft text-soft-ink',
  locked: 'bg-soft text-muted',
} as const;

export function LessonList({ unit }: { unit: LearnUnitView }) {
  const { t, i18n } = useTranslation();
  const language = pickLanguage([i18n.language]);
  return (
    <ul className="-mx-2 flex flex-col">
      {unit.lessons.map((lesson) => {
        const title = lessonById(lesson.id)?.title[language] ?? lesson.id;
        const locked = lesson.status === 'locked';
        const body = (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`font-semibold ${locked ? 'text-muted' : 'text-ink'}`}>{title}</span>
              <span className="text-xs text-muted">
                {lesson.kind === 'drills' ? t('learn.drills') : null}
                {lesson.kind === 'drills' && lesson.best !== null ? ' · ' : null}
                {lesson.best !== null
                  ? t('learn.best', { right: lesson.best, total: lesson.total })
                  : null}
              </span>
            </span>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${chipStyle[lesson.status]}`}
            >
              {t(`learn.status.${lesson.status}`)}
            </span>
          </>
        );
        const row = 'flex items-center gap-3 rounded-lg px-2 py-2.5';
        return (
          <li key={lesson.id}>
            {locked ? (
              <div className={row} aria-disabled>
                {body}
              </div>
            ) : (
              <Link to="/learn/$id" params={{ id: lesson.id }} className={`${row} hover:bg-soft`}>
                {body}
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
