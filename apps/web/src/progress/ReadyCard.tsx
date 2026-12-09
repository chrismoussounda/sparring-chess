import { shownEstimate, showReadiness } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, card, eyebrow, heading, primaryButton } from '../components/ui.js';
import { fetchSkills } from './api.js';
import { dismissReadiness, readDismissal, useReadiness } from './readiness.js';

export function ReadyCard({ username }: { username: string }) {
  const { t } = useTranslation();
  const readiness = useReadiness(username).data;
  const [dismissed, setDismissed] = useState(() => readDismissal(username));
  const shown = !!readiness && showReadiness(readiness, dismissed);
  const estimate = useQuery({
    queryKey: ['skills', username],
    queryFn: () => fetchSkills(username),
    enabled: shown,
  }).data?.estimate;
  if (!shown) return null;
  return (
    <section className={`${card} p-5`} aria-labelledby="ready-online">
      <div className="flex flex-col gap-1.5">
        <span className={eyebrow}>{t('online.card.eyebrow')}</span>
        <h2 id="ready-online" className={`${heading} text-xl`}>
          {t('online.card.title')}
        </h2>
        <p className="text-sm text-muted">
          {estimate
            ? t('online.card.body', { rating: shownEstimate(estimate.rating) })
            : t('online.card.bodyShort')}
        </p>
      </div>
      <div className="flex gap-2">
        <Link to="/learn/online" className={`${primaryButton} flex-1 text-center`}>
          {t('online.card.open')}
        </Link>
        <button
          type="button"
          className={`${button} flex-1`}
          onClick={() => {
            dismissReadiness(username, readiness);
            setDismissed({ solid: readiness.solid, games: readiness.games });
          }}
        >
          {t('online.card.later')}
        </button>
      </div>
    </section>
  );
}
