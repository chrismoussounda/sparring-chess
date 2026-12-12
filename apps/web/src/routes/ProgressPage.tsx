import {
  ACCURACY_WINDOW,
  accuracyTrend,
  inSeries,
  progressTrend,
  ratingSeries,
  rollingMean,
  type OpeningStats,
  type ProgressGame,
  type ProgressResponse,
  type RatingSeries,
} from '@sparring/shared';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useDevice } from '../players/device.js';
import { usePlayer } from '../players/usePlayer.js';
import { ChartSkeleton, TilesSkeleton } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { Disclosure } from '../components/controls/Disclosure.js';
import { Select } from '../components/controls/Select.js';
import { card, eyebrow, heading } from '../components/ui.js';
import { ApiError } from '../players/api.js';
import { changeText, formatNumber, OUTCOME_COLORS, seriesLabel } from '../progress/labels.js';
import { ChartCard, LineChart, SegmentedBar, Swatch, type ChartPoint } from '../progress/charts.js';
import { seriesKey } from '../progress/labels.js';
import { BadgesCard, SkillMap } from '../progress/SkillMap.js';
import { useProgress } from '../progress/useProgress.js';
import { GoalsCard } from '../training/GoalsCard.js';

const MIN_OPENING_GAMES = 3;
const OPENINGS_SHOWN = 8;
const TABLE_GAMES = 20;

export function ProgressPage() {
  const { t } = useTranslation();
  const { handle: username } = useParams({ from: '/u/$handle/progress' });
  const progress = useProgress(username);
  const isNew = usePlayer(username).data?.level === 'new';
  const own = useDevice()?.username === username;
  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('progress.title')} />
      {isNew && (
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6">
          <SkillMap username={username} />
          <div className="flex min-w-0 flex-col gap-4">
            <BadgesCard username={username} />
            {own && <GoalsCard />}
          </div>
        </div>
      )}
      {progress.data ? (
        progress.data.games.length ? (
          <ProgressContent username={username} data={progress.data} />
        ) : (
          !isNew && <p className="text-sm text-muted">{t('progress.empty')}</p>
        )
      ) : progress.error instanceof ApiError && progress.error.status === 404 ? (
        <p role="alert">{t('player.unknown', { username })}</p>
      ) : progress.error ? (
        <LoadError text={t('progress.failed')} onRetry={progress.refetch} />
      ) : (
        <div role="status" aria-label={t('progress.loading')} className="flex flex-col gap-4">
          <TilesSkeleton className="grid grid-cols-2 gap-3 sm:grid-cols-4 tall:grid-cols-2" />
          <div className="flex flex-col gap-4 lg:w-[calc(100%-420px-1.5rem)]">
            <ChartSkeleton title={t('progress.rating')} />
            <ChartSkeleton title={t('progress.accuracy')} />
          </div>
        </div>
      )}
    </main>
  );
}

function ProgressContent({ username, data }: { username: string; data: ProgressResponse }) {
  const { t, i18n } = useTranslation();
  const name = usePlayer(username).data?.displayName ?? username;
  const series = ratingSeries(data.games);
  const [picked, setPicked] = useState<string | null>(null);
  const current = series.find((s) => seriesKey(s) === picked) ?? series[0] ?? null;
  const games = current ? data.games.filter((g) => inSeries(g, current)) : data.games;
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className={eyebrow}>{name}</p>
          <h1 className={`${heading} text-2xl md:text-3xl`}>
            {t('progress.gameCount', { count: games.length })}
          </h1>
          {analysed.length < games.length && (
            <p className="text-sm text-muted">
              {t('progress.analysedOnly', { count: analysed.length, total: games.length })}
            </p>
          )}
        </div>
        {series.length > 1 && current && (
          <Select
            label={t('progress.filter')}
            value={seriesKey(current)}
            options={series.map((s) => ({
              value: seriesKey(s),
              label: `${seriesName(s)} · ${s.points.length}`,
            }))}
            onChange={setPicked}
            className="sm:w-80"
          />
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 tall:grid-cols-2">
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
                ? t('progress.accuracyBefore', {
                    value: num(accuracy.before, 1),
                    count: accuracy.beforeGames,
                  })
                : t('progress.accuracyRecent', { count: accuracy.games })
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

      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          {current && (
            <ChartCard title={t('progress.rating')} aside={seriesName(current)}>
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
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Openings openings={data.openings} />
          <Link
            to="/u/$handle"
            params={{ handle: username }}
            className={`${card} flex-row items-center gap-3 p-4 hover:bg-soft`}
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold">{t('progress.games')}</span>
              <span className="text-sm text-muted">
                {t('progress.gameCount', { count: data.games.length })}
              </span>
            </span>
            <span aria-hidden="true" className="text-muted">
              →
            </span>
          </Link>
          <GameTable games={games} />
        </div>
      </div>
    </>
  );
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className={`${card} gap-0.5 p-4`}>
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="text-3xl font-semibold whitespace-nowrap tabular-nums">{value}</span>
      <span className="text-xs text-muted">{detail}</span>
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
                <span className="min-w-0 flex-1">
                  {o.name} <span className="text-xs text-muted">· {t(`colors.${o.color}`)}</span>
                </span>
                <span className="shrink-0 text-xs text-muted tabular-nums">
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
    <Disclosure
      summary={t('progress.table.show', { count: rows.length })}
      className={`${card} p-4 text-sm`}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-muted">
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
              <tr key={g.id} className="border-t border-line">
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
    </Disclosure>
  );
}
