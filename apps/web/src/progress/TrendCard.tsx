import { progressTrend } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { card, heading, tapArea } from '../components/ui.js';
import { fetchProgress } from './api.js';
import { Sparkline } from './charts.js';
import { changeText, formatNumber, seriesLabel } from './labels.js';

const SPARK_POINTS = 30;

export function TrendCard({ username }: { username: string }) {
  const { t, i18n } = useTranslation();
  const progress = useQuery({
    queryKey: ['progress', username],
    queryFn: () => fetchProgress(username),
  });
  const trend = progress.data ? progressTrend(progress.data.games, new Date()) : null;
  if (!trend) return null;
  const { series, rating, change, accuracy } = trend;
  return (
    <section className={`${card} gap-2 p-5`}>
      <div className="flex items-baseline gap-2">
        <h2 className={`${heading} text-xl`}>{t('progress.title')}</h2>
        <Link
          to="/u/$handle/progress"
          params={{ handle: username }}
          className={`${tapArea} ml-auto text-sm font-semibold text-accent hover:underline`}
        >
          {t('progress.open')}
        </Link>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 flex-col">
          <span className="tabular-nums text-3xl font-semibold">{rating}</span>
          <span className="text-xs text-muted">{changeText(t, change)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <Sparkline values={series.points.slice(-SPARK_POINTS).map((p) => p.rating)} />
        </div>
      </div>
      <p className="text-xs text-muted">
        {seriesLabel(t, i18n.language, series)}
        {accuracy &&
          ` · ${t('progress.dashboardAccuracy', {
            value: formatNumber(i18n.language, accuracy.recent, 1),
            count: accuracy.games,
          })}`}
      </p>
    </section>
  );
}
