import {
  deeperScout,
  SCOUT_DEPTHS,
  TIME_CLASSES,
  type ScoutDepth,
  type ScoutView,
  type Side,
} from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Skeleton } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { useSan } from '../i18n/useSan.js';
import { ApiError } from '../players/api.js';
import { fetchScout, requestScout, SCOUT_REFRESH_MS, scoutBusy, scoutName } from '../scouts/api.js';
import { scoutItemText } from '../scouts/report.js';

export function ScoutReportPage() {
  const { t } = useTranslation();
  const { id } = useParams({ from: '/scout/$id' });
  const scout = useQuery({
    queryKey: ['scout', id],
    queryFn: () => fetchScout(id),
    refetchInterval: (query) =>
      query.state.data && scoutBusy(query.state.data) ? SCOUT_REFRESH_MS : false,
  });
  const missing = scout.error instanceof ApiError && [400, 404].includes(scout.error.status);

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('scout.title')} />
      <Link to="/scout" className="self-start text-sm text-muted underline hover:text-ink">
        {t('scout.another')}
      </Link>
      {scout.data ? (
        <ScoutContent scout={scout.data} />
      ) : missing ? (
        <p className="text-sm">{t('scout.unknown')}</p>
      ) : scout.isError ? (
        <LoadError text={t('scout.loadFailed')} onRetry={scout.refetch} />
      ) : (
        <Skeleton label={t('player.loading')} />
      )}
    </main>
  );
}

function ScoutContent({ scout }: { scout: ScoutView }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const queryClient = useQueryClient();
  const rescout = useMutation({
    mutationFn: (depth: ScoutDepth) =>
      requestScout({ source: scout.source, username: scout.username, depth }),
    onSuccess: (view) => queryClient.setQueryData(['scout', scout.id], view),
  });
  const name = scoutName(scout);
  const busy = scoutBusy(scout);
  const ratings = TIME_CLASSES.flatMap((c) =>
    scout.ratings[c] !== undefined ? [`${t(`timeClasses.${c}`)} ${scout.ratings[c]}`] : [],
  );
  const deeper = SCOUT_DEPTHS.filter((d) => deeperScout(scout.depth, d) !== scout.depth);
  const report = scout.report;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="flex min-w-0 flex-col gap-4">
        <section aria-labelledby="scout-title" className={card}>
          <h1 id="scout-title" className={`${heading} text-2xl break-words md:text-3xl`}>
            {name}
          </h1>
          <p className="text-sm text-muted">
            {[t(`sources.${scout.source}`), ...ratings].join(' · ')}
          </p>
          {busy ? (
            <p aria-live="polite" className="text-sm">
              {t(`scout.status.${scout.status as 'queued' | 'fetching' | 'analysing'}`)}
            </p>
          ) : scout.status === 'failed' ? (
            <>
              <p role="alert" className="text-sm text-danger">
                {scout.error === 'not-found'
                  ? t('scout.notFound', {
                      source: t(`sources.${scout.source}`),
                      username: scout.username,
                    })
                  : t('scout.failed')}
              </p>
              {scout.error !== 'not-found' && (
                <button
                  type="button"
                  className={`${button} self-start`}
                  disabled={rescout.isPending}
                  onClick={() => rescout.mutate(scout.depth)}
                >
                  {t('scout.retry')}
                </button>
              )}
            </>
          ) : (
            <p className="text-sm">
              {[
                t(`scout.depthNames.${scout.depth}`),
                t('scout.games', { count: scout.games }),
                scout.builtAt &&
                  t('scout.builtAt', {
                    date: new Date(scout.builtAt).toLocaleDateString(i18n.language, {
                      dateStyle: 'medium',
                    }),
                  }),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
          {report && (
            <>
              <Link
                to="/play"
                search={{ imitate: scout.id }}
                className={`${primaryButton} mt-1 text-center`}
              >
                {t('scout.play')}
              </Link>
              <p className="text-sm text-muted">{t('scout.playHint')}</p>
            </>
          )}
        </section>

        {report && (
          <section aria-labelledby="expect-title" className={card}>
            <h2 id="expect-title" className={heading}>
              {t('scout.expect')}
            </h2>
            {report.items.length > 0 ? (
              <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                {report.items.map((item, i) => (
                  <li key={i}>{scoutItemText(t, item, name, san, i18n.language)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">{t('scout.noItems')}</p>
            )}
          </section>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-4 empty:hidden">
        {report && (
          <section aria-labelledby="openings-title" className={card}>
            <h2 id="openings-title" className={heading}>
              {t('scout.openings')}
            </h2>
            {(['white', 'black'] as const).map((color) => (
              <OpeningList key={color} scout={scout} color={color} />
            ))}
          </section>
        )}

        {scout.status === 'ready' && deeper.length > 0 && (
          <section aria-labelledby="deeper-title" className={card}>
            <h2 id="deeper-title" className={heading}>
              {t('scout.deeper')}
            </h2>
            {deeper.map((depth) => (
              <div key={depth} className="flex flex-col gap-1">
                <button
                  type="button"
                  className={`${button} self-start`}
                  disabled={rescout.isPending}
                  onClick={() => rescout.mutate(depth)}
                >
                  {t(`scout.depthNames.${depth}`)}
                </button>
                <p className="text-sm text-muted">{t(`scout.depthHints.${depth}`)}</p>
              </div>
            ))}
            {rescout.isError && (
              <p role="alert" className="text-sm text-danger">
                {t('scout.requestFailed')}
              </p>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function OpeningList({ scout, color }: { scout: ScoutView; color: Side }) {
  const { t } = useTranslation();
  const openings = scout.report?.openings.filter((o) => o.color === color) ?? [];
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold tracking-wider text-muted uppercase">
        {t(color === 'white' ? 'scout.asWhite' : 'scout.asBlack')}
      </h3>
      {openings.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line text-sm">
          {openings.map((o) => (
            <li key={o.name} className="flex flex-col py-1.5">
              <span className="font-medium break-words">{o.name}</span>
              <span className="text-muted">
                {t('scout.games', { count: o.games })} ·{' '}
                {t('scout.openingRow', {
                  share: Math.round(o.share * 100),
                  score: Math.round(o.score * 100),
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t('scout.noOpenings')}</p>
      )}
    </div>
  );
}
