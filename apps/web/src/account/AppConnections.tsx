import type { AppConnectionView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { button, card, heading } from '../components/ui.js';
import { mediumDate } from '../i18n/dates.js';
import { errorKey } from './account.js';
import { useAppConnections } from './useAppConnections.js';
import { useConfirm } from './useConfirm.js';

export function AppConnections() {
  const { t, i18n } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const { connections, disconnect } = useAppConnections();
  if (!connections.length) return null;

  const ask = async ({ id, name }: AppConnectionView) => {
    const ok = await confirm({
      title: t('account.apps.confirm', { name }),
      body: t('account.apps.confirmBody'),
      confirmLabel: t('account.apps.disconnect'),
      danger: true,
    });
    if (ok) disconnect.mutate(id);
  };

  return (
    <section className={`${card} p-5`} aria-labelledby="account-apps">
      <h2 id="account-apps" className={`${heading} text-lg`}>
        {t('account.apps.title')}
      </h2>
      <p className="text-sm text-muted">{t('account.apps.help')}</p>
      <ul className="flex flex-col">
        {connections.map((connection) => (
          <li
            key={connection.id}
            className="flex items-center gap-3 border-t border-line py-2 first:border-t-0"
          >
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium wrap-anywhere">{connection.name}</p>
              <p className="text-xs text-muted">
                {t('account.apps.lastUsed', {
                  date: mediumDate(connection.lastUsedAt, i18n.language),
                })}
              </p>
            </div>
            <button
              type="button"
              className={`${button} shrink-0`}
              aria-label={t('account.apps.disconnectLabel', { name: connection.name })}
              disabled={disconnect.isPending}
              onClick={() => void ask(connection)}
            >
              {t('account.apps.disconnect')}
            </button>
          </li>
        ))}
      </ul>
      {disconnect.error && (
        <p className="text-sm text-danger" role="alert">
          {t(errorKey(disconnect.error, {}))}
        </p>
      )}
      {dialog}
    </section>
  );
}
