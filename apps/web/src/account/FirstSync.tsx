import type { SyncPlayerView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { button, primaryButton } from '../components/ui.js';
import { mergePlan } from './mergePlan.js';
import { useOnlinePlayers } from './useOnlineConnection.js';

/** Shows what the first sync brings together before anything is merged. */
export function FirstSync({ onAccept, busy }: { onAccept: () => void; busy: boolean }) {
  const { t } = useTranslation();
  const players = useOnlinePlayers();

  if (players.isError) {
    return (
      <>
        <p className="text-sm text-danger" role="alert">
          {t('account.online.first.failed')}
        </p>
        <button
          type="button"
          className={`${button} self-start`}
          onClick={() => void players.refetch()}
        >
          {t('account.online.first.retry')}
        </button>
      </>
    );
  }
  if (!players.data) {
    return (
      <p className="text-sm text-muted" role="status">
        {t('account.online.first.loading')}
      </p>
    );
  }

  const plan = mergePlan(players.data);
  const line = ({ displayName, games }: SyncPlayerView) =>
    `${displayName} (${t('account.online.first.games', { count: games })})`;
  const groups = [
    {
      key: 'both',
      rows: plan.both.map(({ here, online }) =>
        t('account.online.first.pair', { here: line(here), online: line(online) }),
      ),
    },
    { key: 'up', rows: plan.here.map(line) },
    { key: 'down', rows: plan.online.map(line) },
  ].filter(({ rows }) => rows.length);

  return (
    <>
      <p className="text-sm">
        {t(groups.length ? 'account.online.first.intro' : 'account.online.first.nothing')}
      </p>
      {groups.map(({ key, rows }) => (
        <div key={key} className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold">{t(`account.online.first.${key}`)}</h3>
          <ul className="flex flex-col gap-1 text-sm wrap-anywhere">
            {rows.map((row) => (
              <li key={row}>{row}</li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-xs text-muted">{t('account.online.first.copy')}</p>
      <button
        type="button"
        className={`${primaryButton} self-start`}
        onClick={onAccept}
        disabled={busy}
      >
        {t('account.online.first.accept')}
      </button>
    </>
  );
}
