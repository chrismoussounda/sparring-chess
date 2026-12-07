import type { Lesson, LessonAttemptResult } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { heading, primaryButton } from '../../components/ui.js';
import type { Saved } from '../../learn/offline.js';

export function LessonResult({
  lesson,
  result,
  saving,
  saveFailed,
  onRetrySave,
}: {
  lesson: Lesson;
  result: Saved<LessonAttemptResult> | null;
  saving: boolean;
  saveFailed: boolean;
  onRetrySave: () => void;
}) {
  const { t } = useTranslation();
  if (saveFailed) {
    return (
      <>
        <p role="alert" className="text-sm text-danger">
          {t('learn.result.saveFailed')}
        </p>
        <button type="button" className={`${primaryButton} self-start`} onClick={onRetrySave}>
          {t('learn.result.retry')}
        </button>
      </>
    );
  }
  if (saving || !result) return <p className="text-sm text-muted">{t('learn.result.saving')}</p>;
  const drills = lesson.kind === 'drills';
  return (
    <div className="flex flex-col gap-1" aria-live="polite">
      <h3 className={`${heading} ${result.passed ? 'text-accent' : 'text-danger'}`}>
        {drills
          ? result.passed
            ? t('learn.result.passed')
            : t('learn.result.score', { right: result.right, total: result.total })
          : t('learn.result.title')}
      </h3>
      <p className="text-sm">
        {drills
          ? result.passed
            ? `${t('learn.result.score', { right: result.right, total: result.total })}. ${t('learn.result.passedNext')}`
            : t('learn.result.failed', { need: result.total - 1 })
          : t('learn.result.lessonDone')}
      </p>
      {result.queued && <p className="text-sm text-muted">{t('learn.result.queued')}</p>}
    </div>
  );
}
