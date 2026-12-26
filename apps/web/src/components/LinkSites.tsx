import type { LinkSource, PlayerView } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, linkPlayer } from '../players/api.js';
import { getDevice, setDevice } from '../players/device.js';
import { Segmented } from './controls/Segmented.js';
import { card, field, heading, primaryButton } from './ui.js';
import { linkRefusal } from '../players/api.js';
import { usernameOn } from '../players/imports.js';

declare module '@tanstack/react-router' {
  interface HistoryState {
    mergedVia?: LinkSource;
  }
}

const STATUS_ERRORS: Record<number, string> = {
  400: 'link.invalid',
  404: 'link.unknown',
  429: 'link.busy',
  502: 'link.busy',
};

export function LinkSites({ player }: { player: PlayerView }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const missing = (['chesscom', 'lichess'] as const).filter((source) =>
    source === 'chesscom' ? !player.chesscomUsername : !player.lichessUsername,
  );
  const [picked, setPicked] = useState<LinkSource>('chesscom');
  const only = missing.length === 1 ? missing[0] : undefined;
  const source = missing.includes(picked) ? picked : (missing[0] ?? picked);
  const [username, setUsername] = useState('');
  const mergedVia = useRouterState({ select: (state) => state.location.state.mergedVia });
  const link = useMutation({
    mutationFn: (to: { source: LinkSource; username: string }) =>
      linkPlayer(player.handle, to.source, to.username),
    onSuccess: async ({ player: into, merged }, { source: via }) => {
      setUsername('');
      if (merged) {
        const device = getDevice();
        if (device?.username === player.handle) {
          setDevice({ username: into.handle, token: device.token }, { merged: true });
        }
        await navigate({
          to: '/u/$handle',
          params: { handle: into.handle },
          search: { tab: 'data' },
          state: { mergedVia: via },
        });
        queryClient.removeQueries({ queryKey: ['player', player.handle] });
        await queryClient.invalidateQueries();
      } else {
        await queryClient.invalidateQueries({ queryKey: ['player', player.handle] });
      }
    },
  });
  if (missing.length === 0 && !link.isSuccess && !mergedVia) return null;

  const refused = linkRefusal(link.error);
  const tried = link.variables?.source ?? source;
  const site = t(`sources.${tried}`);
  const other = t(`sources.${tried === 'chesscom' ? 'lichess' : 'chesscom'}`);
  const linked = link.data && usernameOn(player, tried);
  const message = linked
    ? t(link.data?.merged ? 'link.merged' : 'link.done', { source: site })
    : mergedVia && !link.error
      ? t('link.merged', { source: t(`sources.${mergedVia}`) })
      : refused?.error === 'taken'
        ? null
        : refused
          ? t(`link.${refused.error}`, { source: site, other })
          : link.error
            ? t(
                STATUS_ERRORS[link.error instanceof ApiError ? link.error.status : 0] ??
                  'link.failed',
                { source: site },
              )
            : null;

  return (
    <section aria-labelledby="link-title" className={card}>
      <h2 id="link-title" className={`${heading} text-lg`}>
        {only ? t('link.titleOne', { source: t(`sources.${only}`) }) : t('link.title')}
      </h2>
      {missing.length > 0 && (
        <p className="text-sm text-muted">
          {only ? t('link.introOne', { source: t(`sources.${only}`) }) : t('link.intro')}
        </p>
      )}
      <form
        className="@container flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (username.trim()) link.mutate({ source, username: username.trim() });
        }}
      >
        {missing.length > 1 && (
          <Segmented
            label={t('link.site')}
            value={source}
            options={missing.map((value) => ({ value, label: t(`sources.${value}`) }))}
            onChange={(value) => {
              setPicked(value);
              link.reset();
            }}
          />
        )}
        {missing.length > 0 && (
          <>
            <label htmlFor="link-username" className="text-sm font-semibold">
              {t('link.label', { source: t(`sources.${source}`) })}
            </label>
            <div className="flex flex-col gap-2 @[18rem]:flex-row">
              <input
                id="link-username"
                value={username}
                onChange={(event) => {
                  setUsername(event.target.value);
                  if (!link.isPending) link.reset();
                }}
                autoCapitalize="none"
                autoComplete="off"
                spellCheck={false}
                className={`${field} min-w-0 flex-1`}
              />
              <button type="submit" className={primaryButton} disabled={link.isPending}>
                {link.isPending ? t('link.checking') : t('link.submit')}
              </button>
            </div>
          </>
        )}
        <div aria-live="polite" className="text-sm">
          {refused?.error === 'taken' ? (
            <p role="alert" className="text-danger">
              {t('link.taken', { source: site, handle: refused.handle })}{' '}
              <Link to="/account" className="font-semibold underline">
                {t('link.signIn')}
              </Link>
            </p>
          ) : (
            message && (
              <p
                role={link.isError ? 'alert' : undefined}
                className={link.isError ? 'text-danger' : 'text-muted'}
              >
                {message}
              </p>
            )
          )}
        </div>
      </form>
    </section>
  );
}
