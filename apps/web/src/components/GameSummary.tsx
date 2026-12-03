import type { MoveReview } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';

const COUNTED = ['inaccuracy', 'mistake', 'blunder'] as const;

/** The player's accuracy and errors over the moves the coach graded. */
export function GameSummary({ reviews }: { reviews: MoveReview[] }) {
  const { t } = useTranslation();
  const accuracy = reviews.reduce((sum, r) => sum + r.accuracy, 0) / Math.max(reviews.length, 1);
  const headline = t('coach.accuracy', { value: Math.round(accuracy) });
  const counts = COUNTED.map((cls) =>
    t(`coach.count.${cls}`, { count: reviews.filter((r) => r.class === cls).length }),
  );
  useSpeak(reviews.length > 0 ? sentences([headline, ...counts]) : null, { channel: 'summary' });
  if (reviews.length === 0) return null;
  return (
    <p className="rounded-md bg-stone-200 px-3 py-2 text-sm dark:bg-stone-800">
      <span className="font-semibold">{headline}</span>
      {counts.map((count) => (
        <span key={count}>
          {' · '}
          {count}
        </span>
      ))}
    </p>
  );
}
