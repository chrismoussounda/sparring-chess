import type { DrillCounts, RepertoireColor } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';

export function DrillLinks({ color, counts }: { color: RepertoireColor; counts: DrillCounts }) {
  const { t } = useTranslation();
  if (counts.total === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      <Link
        to="/openings/drill"
        search={{ color, mode: 'review' }}
        className={`${counts.due > 0 ? primaryButton : button} flex items-center justify-center px-2 text-center text-sm`}
      >
        {t('drill.reviewCount', { count: counts.due })}
      </Link>
      <Link
        to="/openings/drill"
        search={{ color, mode: 'learn' }}
        className={`${counts.new > 0 && counts.due === 0 ? primaryButton : button} flex items-center justify-center px-2 text-center text-sm`}
      >
        {t('drill.learnCount', { count: counts.new })}
      </Link>
    </div>
  );
}
