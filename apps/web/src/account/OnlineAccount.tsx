import type { OnlineConnectionView } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { button, card, heading, primaryButton } from '../components/ui.js';
import { dateTime } from '../i18n/dates.js';
import { FirstSync } from './FirstSync.js';
import { useConfirm } from './useConfirm.js';
import type { useOnlineConnection } from './useOnlineConnection.js';

interface OnlineAccountProps {
  connection: OnlineConnectionView;
  online: ReturnType<typeof useOnlineConnection>;
}

/** On the desktop app: the account on the website it is connected to. */
export function OnlineAccount({ connection, online }: OnlineAccountProps) {
  const { t } = useTranslation();
  const { confirm, dialog } = useConfirm();
  const site = new URL(connection.site).host;

  const ask = async () => {
    const ok = await confirm({
      title: t('account.online.confirm'),
      body: t('account.online.confirmBody'),
      confirmLabel: t('account.online.disconnect'),
      danger: true,
    });
    if (ok) online.disconnect();
  };

  return (
    <section className={`${card} p-5`} aria-labelledby="online-account">
      <h2 id="online-account" className={`${heading} text-lg`}>
        {t('account.online.title')}
      </h2>
      {connection.connected ? (
        <>
          <p className="text-sm wrap-anywhere">
            {connection.name
              ? t('account.online.connectedAs', { name: connection.name, site })
              : t('account.online.connected', { site })}
          </p>
          {connection.sync.state === 'review' ? (
            <FirstSync onAccept={online.sync} busy={online.busy} />
          ) : (
            <SyncStatus connection={connection} />
          )}
          <div className="flex flex-wrap gap-2">
            {connection.sync.state !== 'review' && (
              <button
                type="button"
                className={button}
                onClick={online.sync}
                disabled={online.busy || connection.sync.state === 'running'}
              >
                {t('account.online.syncNow')}
              </button>
            )}
            <button
              type="button"
              className={button}
              onClick={() => void ask()}
              disabled={online.busy}
            >
              {t('account.online.disconnect')}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm text-muted">{t('account.online.why', { site })}</p>
          {connection.pending && (
            <p className="text-sm" role="status">
              {t('account.online.waiting')}{' '}
              {online.signIn && (
                <a
                  href={online.signIn}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium underline"
                >
                  {t('account.online.open')}
                </a>
              )}
            </p>
          )}
          <button
            type="button"
            className={`${primaryButton} self-start`}
            onClick={online.connect}
            disabled={online.busy}
          >
            {t('account.online.connect')}
          </button>
        </>
      )}
      {online.failed && (
        <p className="text-sm text-danger" role="alert">
          {t('account.errors.failed')}
        </p>
      )}
      {dialog}
    </section>
  );
}

function SyncStatus({ connection: { ready, sync } }: { connection: OnlineConnectionView }) {
  const { t, i18n } = useTranslation();
  const { state, rows, syncedAt } = sync;
  const troubled = state === 'failed' || state === 'version';
  return (
    <div className="flex flex-col gap-1 text-sm" role="status">
      {state === 'running' ? (
        <p>
          {t(ready ? 'account.online.syncing' : 'account.online.first.running', { count: rows })}
        </p>
      ) : state !== 'idle' && state !== 'review' ? (
        <p className={troubled ? 'text-danger' : undefined}>{t(`account.online.${state}`)}</p>
      ) : null}
      {syncedAt && (
        <p className="text-muted">
          {t('account.online.syncedAt', { date: dateTime(syncedAt, i18n.language) })}
        </p>
      )}
    </div>
  );
}
