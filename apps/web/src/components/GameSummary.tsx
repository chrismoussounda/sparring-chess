import type { MoveReview } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

const COUNTED = ['inaccuracy', 'mistake', 'blunder'] as const;

/** The player's accuracy and errors over the moves the coach graded. */
export function GameSummary({ reviews }: { reviews: MoveReview[] }) {
  const { t } = useTranslation();
  if (reviews.length === 0) return null;
  const accuracy = reviews.reduce((sum, r) => sum + r.accuracy, 0) / reviews.length;
  return (
    <p className="rounded-md bg-stone-200 px-3 py-2 text-sm dark:bg-stone-800">
      <span className="font-semibold">{t('coach.accuracy', { value: Math.round(accuracy) })}</span>
      {COUNTED.map((cls) => (
        <span key={cls}>
          {' · '}
          {t(`coach.count.${cls}`, { count: reviews.filter((r) => r.class === cls).length })}
        </span>
      ))}
    </p>
  );
}
