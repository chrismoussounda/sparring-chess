import type { AccountView } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useConfirm } from '../components/controls/useConfirm.js';
import { button } from '../components/ui.js';
import { getDevice, setDevice } from '../players/device.js';
import { forgetPlan } from '../training/usePlan.js';
import { deviceAfterRelease, errorKey } from './account.js';
import { releasePlayer } from './api.js';
import { ACCOUNT_KEY } from './useAccount.js';

export function AccountPlayers({ players }: { players: string[] }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const release = useMutation({
    mutationFn: releasePlayer,
    onSuccess: (_, username) => {
      const view = queryClient.setQueryData<AccountView | null>(
        ACCOUNT_KEY,
        (view) => view && { ...view, players: view.players.filter((p) => p !== username) },
      );
      const device = getDevice();
      const next = deviceAfterRelease(device, username, view?.players ?? []);
      if (next !== device) {
        setDevice(next);
        forgetPlan();
        void queryClient.invalidateQueries({ queryKey: ['player'] });
      } else void queryClient.invalidateQueries({ queryKey: ['player', username] });
    },
  });

  if (!players.length) return <p className="text-sm text-muted">{t('account.noPlayers')}</p>;
  return (
    <>
      <ul className="flex flex-col">
        {players.map((username) => (
          <li
            key={username}
            className="flex items-center gap-2 border-t border-line py-1 first:border-t-0"
          >
            <Link
              to="/u/$handle"
              params={{ handle: username }}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-2 font-semibold hover:text-accent"
            >
              <span className="min-w-0 flex-1 truncate">{username}</span>
              <span aria-hidden="true" className="text-muted">
                →
              </span>
            </Link>
            <button
              type="button"
              className={`${button} shrink-0`}
              disabled={release.isPending}
              aria-label={t('account.releaseLabel', { username })}
              onClick={() =>
                void confirm({
                  title: t('account.releaseConfirm', { username }),
                  body: t('account.releaseBody'),
                  confirmLabel: t('account.release'),
                }).then((ok) => ok && release.mutate(username))
              }
            >
              {t('account.release')}
            </button>
          </li>
        ))}
      </ul>
      {release.error && (
        <p className="text-sm text-danger" role="alert">
          {t(errorKey(release.error, {}))}
        </p>
      )}
      {dialog}
    </>
  );
}
