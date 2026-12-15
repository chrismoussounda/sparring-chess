import { TIME_CLASSES, type PlayerView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChanceStats } from '../components/ChanceStats.js';
import { ExportSection } from '../components/ExportSection.js';
import { GameList } from '../components/GameList.js';
import { LinkSites } from '../components/LinkSites.js';
import { LoadError } from '../components/LoadError.js';
import { PageHeader } from '../components/PageHeader.js';
import { ProfileSection } from '../components/ProfileSection.js';
import { RevengeSection } from '../components/RevengeSection.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { SkeletonCard, TilesSkeleton } from '../components/Skeleton.js';
import { UploadSheet } from '../components/UploadSheet.js';
import { UsernameForm } from '../components/UsernameForm.js';
import {
  ApiError,
  fetchChances,
  fetchPlayer,
  fetchRevenge,
  PITFALL_SCAN_REFRESH_MS,
  syncPlayer,
} from '../players/api.js';
import { isBusy } from '../players/busy.js';
import { formatSpan } from '../players/eta.js';
import { useProfile } from '../players/useProfile.js';
import { useRetryFailed } from '../players/useRetryFailed.js';
import { PLAYER_TABS } from '../players/tabs.js';

const POLL_MS = 4000;

export function PlayerPage() {
  const { t } = useTranslation();
  const { handle: username } = useParams({ from: '/u/$handle' });
  const player = useQuery({
    queryKey: ['player', username],
    queryFn: () => fetchPlayer(username),
    refetchInterval: (query) => (query.state.data && isBusy(query.state.data) ? POLL_MS : false),
  });

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('player.title')} />
      {player.data ? (
        <PlayerContent player={player.data} />
      ) : player.error instanceof ApiError && player.error.status === 404 ? (
        <section className={`${card} lg:max-w-xl`}>
          <h1 className={`${heading} text-2xl`}>{username}</h1>
          <p className="text-sm text-muted">{t('player.unknown', { username })}</p>
          <UsernameForm />
        </section>
      ) : player.error ? (
        <LoadError text={t('player.loadFailed')} onRetry={player.refetch} />
      ) : (
        <OverviewSkeleton label={t('player.loading')} />
      )}
    </main>
  );
}

function PlayerContent({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const { analysed, failed } = player.games;
  const profile = useProfile(player.handle, analysed);
  const revenge = useQuery({
    queryKey: ['revenge', player.handle, analysed],
    queryFn: () => fetchRevenge(player.handle),
    placeholderData: (previous) => previous,
    refetchInterval: (query) =>
      query.state.data?.pitfalls.scanning ? PITFALL_SCAN_REFRESH_MS : false,
  });
  const chances = useQuery({
    queryKey: ['chances', player.handle],
    queryFn: () => fetchChances(player.handle),
  });

  const { tab = 'overview' } = useSearch({ from: '/u/$handle' });
  const tabs = PLAYER_TABS.filter((name) => name !== 'data' || player.canEdit);

  return (
    <div className="flex flex-col gap-4">
      <Progress player={player} />
      <nav
        aria-label={t('player.tabs.label')}
        className="-mx-4 flex gap-1 overflow-x-auto overflow-y-hidden [scrollbar-width:none] border-b border-line px-4 md:mx-0 md:px-0"
      >
        {tabs.map((name) => (
          <Link
            key={name}
            to="/u/$handle"
            params={{ handle: player.handle }}
            search={name === 'overview' ? {} : { tab: name }}
            replace
            activeOptions={{ exact: true, includeSearch: true, explicitUndefined: true }}
            className="shrink-0 border-b-2 border-transparent px-1.5 py-2 text-sm font-semibold text-muted min-[400px]:px-2.5 md:px-3 hover:text-ink aria-[current=page]:border-accent aria-[current=page]:text-ink"
          >
            {t(`player.tabs.${name}`)}
          </Link>
        ))}
      </nav>
      {tab === 'overview' &&
        (profile.data ? (
          <ProfileSection
            username={player.handle}
            profile={profile.data.profile}
            total={player.games.total}
          />
        ) : (
          profile.isPending && <OverviewSkeleton label={t('player.loading')} />
        ))}
      {tab === 'games' && <GameList username={player.handle} refreshKey={analysed + failed} />}
      {tab === 'practice' && (
        <div className="grid gap-4 empty:hidden lg:grid-cols-2 lg:items-start">
          {revenge.data && <RevengeSection overview={revenge.data} canEdit={player.canEdit} />}
          {chances.data && <ChanceStats themes={chances.data.themes} canEdit={player.canEdit} />}
        </div>
      )}
      {tab === 'data' && player.canEdit && (
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <LinkSites player={player} />
          <ExportSection username={player.handle} />
        </div>
      )}
    </div>
  );
}

function OverviewSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-4">
      <TilesSkeleton className="grid grid-cols-2 gap-3 lg:grid-cols-4" />
      <SkeletonCard label={label} rows={4} />
    </div>
  );
}

function Progress({ player }: { player: PlayerView }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const sync = useMutation({
    mutationFn: () => syncPlayer(player.handle),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['player', player.handle] }),
  });
  const { total, analysed, failed } = player.games;
  const importing = player.imports.some((i) => i.status === 'running');
  const importFailed = player.imports.find((i) => i.status === 'failed');
  const linked = Boolean(player.chesscomUsername ?? player.lichessUsername);
  const done = total === 0 ? 0 : Math.round(((analysed + failed) / total) * 100);

  return (
    <section
      aria-labelledby="progress-title"
      className={`${card} lg:flex-row lg:items-center lg:gap-6`}
    >
      <div className="flex min-w-0 flex-col gap-2 lg:flex-1">
        <h1 id="progress-title" className={`${heading} truncate text-2xl md:text-3xl`}>
          {player.displayName}
        </h1>
        {player.displayName.toLowerCase() !== player.handle && (
          <p className="-mt-2 font-mono text-xs text-muted">{player.handle}</p>
        )}
        <p aria-live="polite" className="text-sm text-muted">
          {importing
            ? t('player.importing')
            : total === 0
              ? t('player.noGames')
              : t('player.analysed', { analysed, total })}
        </p>
        {total > 0 && (
          <div
            role="progressbar"
            aria-label={t('player.analysis')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={done}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full rounded-full bg-accent" style={{ width: `${done}%` }} />
          </div>
        )}
        {!importing && player.games.pending > 0 && player.games.secondsPerGame && (
          <p className="text-xs text-muted">
            {t('player.timeLeft', {
              left: formatSpan(player.games.pending * player.games.secondsPerGame, i18n.language),
              pace: formatSpan(player.games.secondsPerGame, i18n.language),
            })}
          </p>
        )}
        {failed > 0 && <FailedGames player={player} />}
        {importFailed && (
          <p role="alert" className="text-sm text-danger">
            {t('player.importFailed', { source: t(`sources.${importFailed.source}`) })}
          </p>
        )}
        {player.imports
          .filter((i) => i.ratings && Object.keys(i.ratings).length > 0)
          .map((i) => (
            <p key={i.source} className="text-sm text-muted">
              {[
                t(`sources.${i.source}`),
                ...TIME_CLASSES.flatMap((c) =>
                  i.ratings?.[c] !== undefined ? [`${t(`timeClasses.${c}`)} ${i.ratings[c]}`] : [],
                ),
              ].join(' · ')}
            </p>
          ))}
        {player.lastSyncAt && (
          <p className="text-xs text-muted">
            {t('player.lastSync', {
              date: new Date(player.lastSyncAt).toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </p>
        )}
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-2 lg:flex">
        {player.canEdit ? (
          <>
            {linked && (
              <button
                type="button"
                className={button}
                disabled={importing || sync.isPending}
                onClick={() => sync.mutate()}
              >
                {t('player.sync')}
              </button>
            )}
            <button type="button" className={button} onClick={() => setUploading(true)}>
              {t('upload.open')}
            </button>
          </>
        ) : (
          <p className="col-span-2 text-xs text-muted lg:max-w-48">{t('player.viewOnly')}</p>
        )}
        {analysed > 0 && (
          <Link
            to="/u/$handle/progress"
            params={{ handle: player.handle }}
            className={`${button} text-center`}
          >
            {t('progress.open')}
          </Link>
        )}
        {player.canEdit && analysed > 0 && (
          <Link to="/puzzles" className={`${primaryButton} text-center`}>
            {t('puzzles.open')}
          </Link>
        )}
      </div>
      {uploading && <UploadSheet username={player.handle} onClose={() => setUploading(false)} />}
    </section>
  );
}

function FailedGames({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const retry = useRetryFailed(player.handle);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-sm text-muted">{t('player.failed', { count: player.games.failed })}</p>
      {player.canEdit && (
        <button
          type="button"
          className={button}
          disabled={retry.isPending}
          onClick={() => retry.mutate()}
        >
          {t('player.retryFailed')}
        </button>
      )}
      {retry.isError && (
        <p role="alert" className="w-full text-sm text-danger">
          {t('player.retryError')}
        </p>
      )}
    </div>
  );
}
