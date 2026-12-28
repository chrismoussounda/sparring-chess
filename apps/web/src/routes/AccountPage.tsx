import { Link, Navigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { oauthNotice, PROVIDER_NAMES } from '../account/account.js';
import { AccountDetails } from '../account/AccountDetails.js';
import { AuthForms } from '../account/AuthForms.js';
import { heldConnect } from '../account/connectApp.js';
import { LichessConnection } from '../account/LichessConnection.js';
import { OnlineAccount } from '../account/OnlineAccount.js';
import { useAccount } from '../account/useAccount.js';
import { useOnlineConnection } from '../account/useOnlineConnection.js';
import { Skeleton } from '../components/Skeleton.js';
import { PageHeader } from '../components/PageHeader.js';
import { LoadError } from '../components/LoadError.js';
import { eyebrow, heading, tapArea } from '../components/ui.js';

export function AccountPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: '/account' });
  const { account, failed, refresh } = useAccount();
  const notice = oauthNotice(search);
  const online = useOnlineConnection();
  const { connection } = online;
  // On the desktop app, the account behind an online one has nothing to sign in with.
  const details =
    account && (!connection || account.email || account.google || account.lichess) ? account : null;
  const connect = account ? heldConnect() : null;
  if (connect) return <Navigate to="/connect-app" search={connect} replace />;

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('account.title')} />
      {account ? (
        <div className="min-w-0">
          <p className={eyebrow}>{t('account.title')}</p>
          <h1 className={`${heading} text-xl break-all md:text-3xl`}>
            {account.email ?? account.players[0] ?? t('account.title')}
          </h1>
        </div>
      ) : (
        <h1 className="sr-only">{t('account.title')}</h1>
      )}
      {notice && (
        <p
          className={`rounded-xl p-3 text-sm ${notice.ok ? 'bg-soft text-soft-ink' : 'border border-line bg-surface text-danger'}`}
          role={notice.ok ? 'status' : 'alert'}
        >
          {t(notice.key, { provider: PROVIDER_NAMES[notice.provider] })}
        </p>
      )}
      {connection && <OnlineAccount connection={connection} online={online} />}
      {connection?.connected ? null : details ? (
        <AccountDetails account={details} />
      ) : connection ? null : account === null && connection === null ? (
        <AuthForms />
      ) : failed ? (
        <LoadError text={t('account.errors.failed')} onRetry={refresh} />
      ) : (
        <Skeleton label={t('account.loading')} />
      )}
      <LichessConnection />
      <nav className="flex gap-4 text-sm text-muted">
        <Link to="/" className={`${tapArea} underline underline-offset-4 hover:text-ink`}>
          {t('account.home')}
        </Link>
        <Link to="/privacy" className={`${tapArea} underline underline-offset-4 hover:text-ink`}>
          {t('privacy.link')}
        </Link>
      </nav>
    </main>
  );
}
