import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COUNTED, summarySpeech } from '../play/summary.js';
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
  const [resultSaid, setResultSaid] = useState(false);
  const spoken = sentences(summarySpeech(result, stats, { pending, resultSaid }));
  const [settled, setSettled] = useState<{ text: string; channel: string } | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => {
      // Numbers that follow the result get their own channel, so they queue behind it.
      setSettled({ text: spoken, channel: resultSaid ? 'stats-after' : 'stats' });
      if (pending) setResultSaid(true);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [spoken, pending, resultSaid]);
  // Its own channel: the review's numbers land as the three things start, and must queue, not cut them.
  useSpeak(settled?.text || null, { channel: settled?.channel });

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
