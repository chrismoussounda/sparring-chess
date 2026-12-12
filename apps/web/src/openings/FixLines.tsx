import type { FixLine, RepertoireColor } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { coachSettings } from '../coach/settings.js';
import { useSan } from '../i18n/useSan.js';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { usePrefs } from '../prefs.js';
import { fetchFixLines } from './api.js';
import { numberedSans } from './numbered.js';
import { usePlayerRating } from './rating.js';

function LineItem({ fen, line }: { fen: string; line: FixLine }) {
  const { t } = useTranslation();
  const san = useSan();
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-soft px-3 py-2">
      <span className="text-xs font-semibold text-soft-ink">
        {line.kind === 'engine'
          ? t('habits.lines.engine')
          : t('habits.lines.played', {
              count: line.games ?? 0,
              share: Math.round((line.share ?? 0) * 100),
            })}
      </span>
      <span className="text-sm font-medium tabular-nums">
        {numberedSans(
          fen,
          line.san.map((s) => san(s)),
        )}
      </span>
      <p className="text-sm">{line.text ?? t('habits.lines.noText')}</p>
    </li>
  );
}

/** The engine's line after a fix and the replies people play to it, with the coach's words. */
export function FixLines({
  color,
  position,
  username,
}: {
  color: RepertoireColor;
  position: string;
  username: string;
}) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const isNew = useIsNewPlayer();
  const [rating, , ready] = usePlayerRating(username);
  const { lang, tone, simple } = coachSettings(prefs, i18n.language, isNew);
  const lines = useQuery({
    queryKey: ['fix-lines', username, color, position, rating, lang, tone, simple],
    queryFn: () => fetchFixLines(color, position, { rating, lang, tone, simple }),
    enabled: ready,
    staleTime: Infinity,
  });
  if (lines.isError) return <p className="text-sm text-danger">{t('habits.lines.failed')}</p>;
  if (!lines.data) {
    return (
      <p role="status" className="text-sm text-muted">
        {t('habits.lines.loading')}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {lines.data.lines.map((line) => (
        <LineItem key={line.uci.join(' ')} fen={lines.data.fen} line={line} />
      ))}
    </ul>
  );
}
