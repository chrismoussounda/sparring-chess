import { progressTrend } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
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
    <section className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700">
      <div className="flex items-baseline gap-2">
        <h2 className="text-sm font-semibold">{t('progress.title')}</h2>
        <span className="ml-auto text-xs text-stone-500">
          {seriesLabel(t, i18n.language, series)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <div className="flex shrink-0 flex-col">
          <span className="text-2xl font-semibold tabular-nums">{rating}</span>
          <span className="text-xs text-stone-500">{changeText(t, change)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <Sparkline values={series.points.slice(-SPARK_POINTS).map((p) => p.rating)} />
        </div>
      </div>
      {accuracy && (
        <p className="text-xs text-stone-500">
          {t('progress.dashboardAccuracy', {
            value: formatNumber(i18n.language, accuracy.recent, 1),
          })}
        </p>
      )}
      <Link
        to="/u/$username/progress"
        params={{ username }}
        className="text-sm underline underline-offset-4"
      >
        {t('progress.open')}
      </Link>
    </section>
  );
}
