import {
  ACCURACY_WINDOW,
  accuracyTrend,
  progressTrend,
  ratingSeries,
  rollingMean,
  type OpeningStats,
  type ProgressGame,
  type ProgressResponse,
  type RatingSeries,
} from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../components/PageHeader.js';
import { choice } from '../components/ui.js';
import { ApiError } from '../players/api.js';
import { fetchProgress } from '../progress/api.js';
import { changeText, formatNumber, OUTCOME_COLORS, seriesLabel } from '../progress/labels.js';
import { ChartCard, LineChart, SegmentedBar, Swatch, type ChartPoint } from '../progress/charts.js';

const MIN_OPENING_GAMES = 3;
const OPENINGS_SHOWN = 8;
const TABLE_GAMES = 20;

const seriesKey = (s: RatingSeries) => `${s.source}|${s.timeClass}`;

export function ProgressPage() {
  const { t } = useTranslation();
  const { username } = useParams({ from: '/u/$username/progress' });
  const progress = useQuery({
    queryKey: ['progress', username],
    queryFn: () => fetchProgress(username),
  });
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={username} />
      <div className="flex items-baseline gap-3">
        <h1 className="text-xl font-bold">{t('progress.title')}</h1>
        <Link
          to="/u/$username"
          params={{ username }}
          className="ml-auto text-sm text-stone-500 underline underline-offset-4"
        >
          {t('progress.games')}
        </Link>
      </div>
      {progress.data ? (
        progress.data.games.length ? (
          <ProgressContent data={progress.data} />
        ) : (
          <p className="text-sm text-stone-500">{t('progress.empty')}</p>
        )
      ) : progress.error instanceof ApiError && progress.error.status === 404 ? (
        <p role="alert">{t('player.unknown', { username })}</p>
      ) : progress.error ? (
        <p role="alert">{t('progress.failed')}</p>
      ) : (
        <p className="text-sm text-stone-500">{t('progress.loading')}</p>
      )}
    </main>
  );
}

function ProgressContent({ data }: { data: ProgressResponse }) {
  const { t, i18n } = useTranslation();
  const series = ratingSeries(data.games);
  const [picked, setPicked] = useState<string | null>(null);
  const current = series.find((s) => seriesKey(s) === picked) ?? series[0] ?? null;
  const games = current ? data.games.filter((g) => g.timeClass === current.timeClass) : data.games;
  const trend = progressTrend(games, new Date());
  const accuracy = accuracyTrend(games);
  const short = (at: string | number) =>
    new Date(at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
  const withYear = (at: number) =>
    new Date(at).toLocaleDateString(i18n.language, { month: 'short', year: 'numeric' });
  const seriesName = (s: RatingSeries) => seriesLabel(t, i18n.language, s);
  const num = (v: number, digits: number) => formatNumber(i18n.language, v, digits);
  const percent = (v: number, digits: number) => t('progress.percent', { value: num(v, digits) });

  const analysed = games.filter((g) => g.accuracy !== null);
  const accuracyLine = rollingMean(
    analysed.map((g) => g.accuracy!),
    ACCURACY_WINDOW,
  ).map((v, i): ChartPoint => ({
    x: Date.parse(analysed[i]!.playedAt),
    y: v,
    tip: t('progress.tips.accuracy', { date: short(analysed[i]!.playedAt), value: num(v, 1) }),
  }));
  const withBlunders = games.filter((g) => g.blunders !== null);
  const blunderLine = rollingMean(
    withBlunders.map((g) => g.blunders!),
    ACCURACY_WINDOW,
  ).map((v, i): ChartPoint => ({
    x: Date.parse(withBlunders[i]!.playedAt),
    y: v,
    tip: t('progress.tips.blunders', { date: short(withBlunders[i]!.playedAt), value: num(v, 1) }),
  }));

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile
          label={current ? seriesName(current) : t('progress.rating')}
          value={trend ? String(trend.rating) : '—'}
          detail={trend ? changeText(t, trend.change) : t('progress.noRated')}
        />
        <Tile
          label={t('progress.accuracy')}
          value={accuracy ? percent(accuracy.recent, 1) : '—'}
          detail={
            !accuracy
              ? t('progress.noAccuracy')
              : accuracy.before !== null
                ? t('progress.accuracyBefore', { value: num(accuracy.before, 1) })
                : t('progress.accuracyRecent')
          }
        />
        <Tile
          label={t('progress.puzzle')}
          value={data.puzzleRating ? String(data.puzzleRating.rating) : '—'}
          detail={
            data.puzzleRating
              ? t('progress.puzzleGames', { count: data.puzzleRating.games })
              : t('progress.noPuzzle')
          }
        />
        <Tile
          label={t('progress.timeTrouble')}
          value={data.timeTrouble ? percent(data.timeTrouble.share * 100, 0) : '—'}
          detail={data.timeTrouble ? t('progress.timeTroubleShare') : t('progress.noTimeTrouble')}
        />
      </div>

      {series.length > 1 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('progress.filter')}>
          {series.map((s) => (
            <button
              key={seriesKey(s)}
              type="button"
              className={choice}
              aria-pressed={s === current}
              onClick={() => setPicked(seriesKey(s))}
            >
              {seriesName(s)} · {s.points.length}
            </button>
          ))}
        </div>
      )}

      {current && (
        <ChartCard title={t('progress.charts.rating', { series: seriesName(current) })}>
          <LineChart
            label={t('progress.charts.rating', { series: seriesName(current) })}
            line={current.points.map((p) => ({
              x: Date.parse(p.at),
              y: p.rating,
              tip: t('progress.tips.rating', { date: short(p.at), value: p.rating }),
            }))}
            format={(v) => String(Math.round(v))}
            formatX={withYear}
          />
        </ChartCard>
      )}

      {accuracyLine.length > 0 && (
        <ChartCard
          title={t('progress.charts.accuracy')}
          note={t('progress.charts.accuracyNote', { count: ACCURACY_WINDOW })}
        >
          <LineChart
            label={t('progress.charts.accuracy')}
            line={accuracyLine}
            dots={analysed.map((g) => ({ x: Date.parse(g.playedAt), y: g.accuracy!, tip: '' }))}
            format={(v) => String(Math.round(v))}
            formatX={withYear}
          />
        </ChartCard>
      )}

      {blunderLine.length > 0 && (
        <ChartCard
          title={t('progress.charts.blunders')}
          note={t('progress.charts.blundersNote', { count: ACCURACY_WINDOW })}
        >
          <LineChart
            label={t('progress.charts.blunders')}
            line={blunderLine}
            yFloor={0}
            format={(v) => num(v, Number.isInteger(v) ? 0 : 1)}
            formatX={withYear}
          />
        </ChartCard>
      )}

      <Openings openings={data.openings} />
      <GameTable games={games} />
    </>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-md border border-stone-300 p-3 dark:border-stone-700">
      <span className="text-xs text-stone-500">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-stone-500">{detail}</span>
    </div>
  );
}

function Openings({ openings }: { openings: OpeningStats[] }) {
  const { t } = useTranslation();
  const shown = openings
    .filter((o) => o.games >= MIN_OPENING_GAMES)
    .sort((a, b) => b.games - a.games)
    .slice(0, OPENINGS_SHOWN);
  if (!shown.length) return null;
  const outcomes = ['win', 'draw', 'loss'] as const;
  return (
    <ChartCard
      title={t('progress.charts.openings')}
      note={t('progress.charts.openingsNote', { count: MIN_OPENING_GAMES })}
    >
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
        {outcomes.map((o) => (
          <span key={o} className="flex items-center gap-1.5">
            <Swatch color={OUTCOME_COLORS[o]} />
            {t(`games.${o}`)}
          </span>
        ))}
      </div>
      <ul className="flex flex-col gap-3">
        {shown.map((o) => {
          const counts = { win: o.wins, draw: o.draws, loss: o.losses };
          const record = { wins: o.wins, draws: o.draws, losses: o.losses };
          return (
            <li key={`${o.color}|${o.name}`} className="flex flex-col gap-1">
              <div className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {o.name}{' '}
                  <span className="text-xs text-stone-500">· {t(`colors.${o.color}`)}</span>
                </span>
                <span className="shrink-0 text-xs text-stone-500 tabular-nums">
                  {t('progress.record', record)}
                </span>
              </div>
              <SegmentedBar
                label={`${o.name}: ${t('profile.results', record)}`}
                parts={outcomes.map((k) => ({
                  key: k,
                  value: counts[k],
                  color: OUTCOME_COLORS[k],
                  tip: `${t(`games.${k}`)}: ${counts[k]}`,
                }))}
              />
            </li>
          );
        })}
      </ul>
    </ChartCard>
  );
}

function GameTable({ games }: { games: ProgressGame[] }) {
  const { t, i18n } = useTranslation();
  const rows = games.slice(-TABLE_GAMES).reverse();
  const cell = 'px-2 py-1 text-right tabular-nums';
  return (
    <details className="rounded-md border border-stone-300 p-3 text-sm dark:border-stone-700">
      <summary className="cursor-pointer font-semibold">
        {t('progress.table.show', { count: rows.length })}
      </summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-stone-500">
            <tr>
              <th className="px-2 py-1 text-left font-normal">{t('progress.table.date')}</th>
              <th className="px-2 py-1 text-left font-normal">{t('progress.table.result')}</th>
              <th className={`${cell} font-normal`}>{t('progress.rating')}</th>
              <th className={`${cell} font-normal`}>{t('progress.accuracy')}</th>
              <th className={`${cell} font-normal`}>{t('progress.table.blunders')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.id} className="border-t border-stone-200 dark:border-stone-800">
                <td className="px-2 py-1">
                  <Link
                    to="/games/$id"
                    params={{ id: g.id }}
                    className="underline underline-offset-2"
                  >
                    {new Date(g.playedAt).toLocaleDateString(i18n.language, {
                      day: 'numeric',
                      month: 'short',
                      year: '2-digit',
                    })}
                  </Link>
                </td>
                <td className="px-2 py-1">{t(`games.${g.outcome}`)}</td>
                <td className={cell}>{g.rating ?? '—'}</td>
                <td className={cell}>
                  {g.accuracy === null ? '—' : formatNumber(i18n.language, g.accuracy, 1)}
                </td>
                <td className={cell}>{g.blunders ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
