import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COUNTED } from '../play/summary.js';
import type { GameSummaryState } from '../play/useGameSummary.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';

/** The last move's review lands just after the game ends; speaking before it would restart mid-sentence. */
const SETTLE_MS = 1500;

/**
 * The player's accuracy and errors; the voice says the result first. While the full analysis runs,
 * the live numbers are marked as a quick check, then replaced by the review's own.
 */
export function GameSummary({
  state: { summary, pending, graded },
  result,
}: {
  state: GameSummaryState;
  result: string;
}) {
  const { t } = useTranslation();
  const headline = summary && t('coach.accuracy', { value: Math.round(summary.accuracy) });
  const counts = summary
    ? COUNTED.map((cls) => t(`coach.count.${cls}`, { count: summary.counts[cls] }))
    : [];
  const stats = headline ? [headline, ...counts] : [];
  // The result is said once: while the full analysis runs, its numbers follow when they land.
  const [resultSaid, setResultSaid] = useState(pending);
  if (pending && !resultSaid) setResultSaid(true);
  const spoken = sentences(pending ? [result] : resultSaid ? stats : [result, ...stats]);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(spoken), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [spoken]);
  // Its own channel: the review's numbers land as the three things start, and must queue, not cut them.
  useSpeak(settled || null, { channel: 'stats' });

  const partial = graded && graded.done < graded.total;
  const note = pending
    ? partial
      ? t('coach.summary.livePartial', graded)
      : t('coach.summary.live')
    : partial
      ? t('coach.summary.partial', graded)
      : null;
  if (!summary && !pending) return null;
  return (
    <div aria-live="polite" className="rounded-xl bg-soft px-3 py-2 text-sm text-soft-ink">
      {summary && (
        <p>
          <span className="font-semibold">{headline}</span>
          {counts.map((count) => (
            <span key={count}>
              {' · '}
              {count}
            </span>
          ))}
        </p>
      )}
      {(note || !summary) && (
        <p className="text-xs opacity-80">{summary ? note : t('coach.summary.checking')}</p>
      )}
    </div>
  );
}
