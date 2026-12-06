import type { PlayerView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChanceStats } from '../components/ChanceStats.js';
import { ExportSection } from '../components/ExportSection.js';
import { GameList } from '../components/GameList.js';
import { LinkSites } from '../components/LinkSites.js';
import { PageHeader } from '../components/PageHeader.js';
import { ProfileSection } from '../components/ProfileSection.js';
import { RevengeSection } from '../components/RevengeSection.js';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { UploadSheet } from '../components/UploadSheet.js';
import { UsernameForm } from '../components/UsernameForm.js';
import {
  ApiError,
  fetchChances,
  fetchPlayer,
  fetchProfile,
  fetchRevenge,
  PITFALL_SCAN_REFRESH_MS,
  syncPlayer,
} from '../players/api.js';

const POLL_MS = 4000;

const isBusy = (player: PlayerView) =>
  player.games.pending > 0 || player.imports.some((i) => i.status === 'running');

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
        <p role="alert">{t('player.loadFailed')}</p>
      ) : (
        <p className="text-sm text-muted">{t('player.loading')}</p>
      )}
    </main>
  );
}

function PlayerContent({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const { analysed, failed } = player.games;
  const profile = useQuery({
    queryKey: ['profile', player.handle, analysed],
    queryFn: () => fetchProfile(player.handle),
    placeholderData: (previous) => previous,
  });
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

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="contents flex-col gap-4 lg:flex lg:min-w-0">
        <Progress player={player} />
        {player.canEdit && (
          <div className="order-1 empty:hidden lg:order-none">
            <LinkSites player={player} />
          </div>
        )}
        <div className="order-6 lg:order-none">
          <GameList username={player.handle} refreshKey={analysed + failed} />
        </div>
      </div>
      <div className="contents flex-col gap-4 lg:flex lg:min-w-0">
        {(player.canEdit || analysed > 0) && (
          <nav
            aria-label={t('player.actions')}
            className="order-2 grid gap-2 sm:grid-cols-3 lg:order-none"
          >
            {player.canEdit && analysed > 0 && (
              <Link to="/puzzles" className={`${primaryButton} text-center`}>
                {t('puzzles.open')}
              </Link>
            )}
            {player.canEdit && (
              <Link to="/scout" className={`${button} text-center`}>
                {t('player.scout')}
              </Link>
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
          </nav>
        )}
        {profile.data && (
          <div className="order-3 lg:order-none">
            <ProfileSection username={player.handle} profile={profile.data.profile} />
          </div>
        )}
        {revenge.data && (
          <div className="order-4 empty:hidden lg:order-none">
            <RevengeSection overview={revenge.data} canEdit={player.canEdit} />
          </div>
        )}
        {chances.data && (
          <div className="order-5 empty:hidden lg:order-none">
            <ChanceStats themes={chances.data.themes} canEdit={player.canEdit} />
          </div>
        )}
        {player.canEdit && (
          <div className="order-7 lg:order-none">
            <ExportSection username={player.handle} />
          </div>
        )}
      </div>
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
    <section aria-labelledby="progress-title" className={`${card} order-1 lg:order-none`}>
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
      {failed > 0 && <p className="text-sm text-muted">{t('player.failed', { count: failed })}</p>}
      {importFailed && (
        <p role="alert" className="text-sm text-danger">
          {t('player.importFailed', { source: t(`sources.${importFailed.source}`) })}
        </p>
      )}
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
      {player.canEdit ? (
        <div className={`grid gap-2 ${linked ? 'grid-cols-2' : ''}`}>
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
        </div>
      ) : (
        <p className="text-xs text-muted">{t('player.viewOnly')}</p>
      )}
      {uploading && <UploadSheet username={player.handle} onClose={() => setUploading(false)} />}
    </section>
  );
}
