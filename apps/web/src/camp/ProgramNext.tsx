import type { DrillMode } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';
import { relativeTime } from '../puzzles/time.js';
import { usePrograms } from './usePrograms.js';

export function ProgramNext({
  id,
  mode,
  saved,
  onAgain,
}: {
  id: string;
  mode: DrillMode;
  /** Answers saved so far: the counts are read again as late ones land. */
  saved: number;
  onAgain: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data, refetch } = usePrograms();
  useEffect(() => {
    void refetch();
  }, [saved, refetch]);
  const view = data?.find((program) => program.id === id);
  const waiting = { review: view?.drill.due ?? 0, learn: view?.drill.new ?? 0, fixes: 0 };
  const other = mode === 'review' ? 'learn' : 'review';
  const label = (of: DrillMode) =>
    t(of === 'review' ? 'drill.reviewCount' : 'drill.learnCount', { count: waiting[of] });

  return (
    <>
      {view?.drill.next && view.drill.due === 0 && (
        <p className="text-sm text-muted">
          {t('drill.summary.next', {
            count: view.drill.next.count,
            when: relativeTime(view.drill.next.at, i18n.language),
          })}
        </p>
      )}
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        {waiting[mode] > 0 && (
          <button type="button" className={primaryButton} onClick={onAgain}>
            {label(mode)}
          </button>
        )}
        {view && waiting[other] > 0 && (
          <Link
            to="/openings/drill"
            search={{ color: view.color, mode: other, program: id }}
            className={`${waiting[mode] > 0 ? button : primaryButton} text-center`}
          >
            {label(other)}
          </Link>
        )}
        <Link to="/camp" search={{}} className={`${button} text-center`}>
          {t('drill.program.back')}
        </Link>
      </div>
    </>
  );
}
