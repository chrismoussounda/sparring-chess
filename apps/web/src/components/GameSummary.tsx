import type { MoveReview } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';

const COUNTED = ['inaccuracy', 'mistake', 'blunder'] as const;
/** The last move's review lands just after the game ends; speaking before it would restart mid-sentence. */
const SETTLE_MS = 1500;

/** The player's accuracy and errors over the moves the coach graded; the voice says the result first. */
export function GameSummary({ reviews, result }: { reviews: MoveReview[]; result: string }) {
  const { t } = useTranslation();
  const accuracy = reviews.reduce((sum, r) => sum + r.accuracy, 0) / Math.max(reviews.length, 1);
  const headline = t('coach.accuracy', { value: Math.round(accuracy) });
  const counts = COUNTED.map((cls) =>
    t(`coach.count.${cls}`, { count: reviews.filter((r) => r.class === cls).length }),
  );
  const spoken = sentences(reviews.length > 0 ? [result, headline, ...counts] : [result]);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(spoken), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [spoken]);
  useSpeak(settled, { channel: 'summary' });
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
