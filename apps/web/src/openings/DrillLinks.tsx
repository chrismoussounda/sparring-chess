import type { DrillCounts, RepertoireColor } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';

export function DrillLinks({
  color,
  counts,
  size = 'md',
}: {
  color: RepertoireColor;
  counts: DrillCounts;
  size?: 'md' | 'sm';
}) {
  const { t } = useTranslation();
  if (counts.total === 0) return null;
  const pad = size === 'sm' ? 'py-1.5 text-xs' : 'text-sm';
  return (
    <div className="grid grid-cols-2 gap-2">
      <Link
        to="/openings/drill"
        search={{ color, mode: 'review' }}
        className={`${counts.due > 0 ? primaryButton : button} flex items-center justify-center px-2 text-center ${pad}`}
      >
        {t('drill.reviewCount', { count: counts.due })}
      </Link>
      {counts.new === 0 ? (
        <button type="button" disabled className={`${button} px-2 ${pad}`}>
          {t('drill.learnCount', { count: 0 })}
        </button>
      ) : (
        <Link
          to="/openings/drill"
          search={{ color, mode: 'learn' }}
          className={`${counts.due === 0 ? primaryButton : button} flex items-center justify-center px-2 text-center ${pad}`}
        >
          {t('drill.learnCount', { count: counts.new })}
        </Link>
      )}
    </div>
  );
}
