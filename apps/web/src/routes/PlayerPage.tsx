import type { PlayerView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChanceStats } from '../components/ChanceStats.js';
import { GameList } from '../components/GameList.js';
import { PageHeader } from '../components/PageHeader.js';
import { ProfileSection } from '../components/ProfileSection.js';
import { RevengeSection } from '../components/RevengeSection.js';
import { button, primaryButton } from '../components/ui.js';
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
  const { username } = useParams({ from: '/u/$username' });
  const player = useQuery({
    queryKey: ['player', username],
    queryFn: () => fetchPlayer(username),
    refetchInterval: (query) => (query.state.data && isBusy(query.state.data) ? POLL_MS : false),
  });

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={username} />
      {player.data ? (
        <PlayerContent player={player.data} />
      ) : player.error instanceof ApiError && player.error.status === 404 ? (
        <section className="flex flex-col gap-3">
          <p>{t('player.unknown', { username })}</p>
          <UsernameForm />
        </section>
      ) : player.error ? (
        <p role="alert">{t('player.loadFailed')}</p>
      ) : (
        <p className="text-stone-500">{t('player.loading')}</p>
      )}
    </main>
  );
}

function PlayerContent({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const { analysed, failed } = player.games;
  const profile = useQuery({
    queryKey: ['profile', player.username, analysed],
    queryFn: () => fetchProfile(player.username),
    placeholderData: (previous) => previous,
  });
  const revenge = useQuery({
    queryKey: ['revenge', player.username, analysed],
    queryFn: () => fetchRevenge(player.username),
    placeholderData: (previous) => previous,
    refetchInterval: (query) =>
      query.state.data?.pitfalls.scanning ? PITFALL_SCAN_REFRESH_MS : false,
  });
  const chances = useQuery({
    queryKey: ['chances', player.username],
    queryFn: () => fetchChances(player.username),
  });

  return (
    <>
      <Progress player={player} />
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
          to="/u/$username/progress"
          params={{ username: player.username }}
          className={`${button} text-center`}
        >
          {t('progress.open')}
        </Link>
      )}
      {profile.data && <ProfileSection username={player.username} profile={profile.data.profile} />}
      {revenge.data && <RevengeSection overview={revenge.data} canEdit={player.canEdit} />}
      {chances.data && <ChanceStats themes={chances.data.themes} canEdit={player.canEdit} />}
      <GameList username={player.username} refreshKey={analysed + failed} />
    </>
  );
}

function Progress({ player }: { player: PlayerView }) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const sync = useMutation({
    mutationFn: () => syncPlayer(player.username),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['player', player.username] }),
  });
  const { total, analysed, failed } = player.games;
  const importing = player.imports.some((i) => i.status === 'running');
  const importFailed = player.imports.find((i) => i.status === 'failed');
  const done = total === 0 ? 0 : Math.round(((analysed + failed) / total) * 100);

  return (
    <section
      aria-labelledby="progress-title"
      className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
    >
      <h1 id="progress-title" className="text-xl font-bold">
        {player.username}
      </h1>
      <p aria-live="polite" className="text-sm">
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
          className="h-2 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
        >
          <div className="h-full bg-emerald-500" style={{ width: `${done}%` }} />
        </div>
      )}
      {failed > 0 && (
        <p className="text-sm text-stone-500">{t('player.failed', { count: failed })}</p>
      )}
      {importFailed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {t('player.importFailed', { source: t(`sources.${importFailed.source}`) })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {player.lastSyncAt && (
          <p className="text-xs text-stone-500">
            {t('player.lastSync', {
              date: new Date(player.lastSyncAt).toLocaleString(i18n.language, {
                dateStyle: 'medium',
                timeStyle: 'short',
              }),
            })}
          </p>
        )}
        {player.canEdit && (
          <button
            type="button"
            className={`${button} ml-auto`}
            disabled={importing || sync.isPending}
            onClick={() => sync.mutate()}
          >
            {t('player.sync')}
          </button>
        )}
      </div>
      {player.canEdit ? (
        <button type="button" className={button} onClick={() => setUploading(true)}>
          {t('upload.open')}
        </button>
      ) : (
        <p className="text-xs text-stone-500">{t('player.viewOnly')}</p>
      )}
      {uploading && <UploadSheet username={player.username} onClose={() => setUploading(false)} />}
    </section>
  );
}
