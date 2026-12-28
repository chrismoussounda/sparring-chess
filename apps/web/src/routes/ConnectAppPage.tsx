import type { AccountView, AppConnectRequest } from '@sparring/shared';
import { Link, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey, VERIFY_ERRORS } from '../account/account.js';
import { AuthForms } from '../account/AuthForms.js';
import { accountName, connectRequest, dropConnect, holdConnect } from '../account/connectApp.js';
import { useAccount } from '../account/useAccount.js';
import { useAuthorizeApp } from '../account/useAppConnections.js';
import { useLeaveAccount } from '../account/useLeaveAccount.js';
import { LoadError } from '../components/LoadError.js';
import { PageHeader } from '../components/PageHeader.js';
import { Skeleton } from '../components/Skeleton.js';
import { button, card, heading, primaryButton, tapArea } from '../components/ui.js';

/** Where the desktop app sends the browser to be connected to the player's online account. */
export function ConnectAppPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: '/connect-app' });
  const { account, failed, refresh } = useAccount();
  // The router leaves the raw parameters beside the parsed ones.
  const request = useMemo(() => connectRequest(search), [search]);

  useEffect(() => {
    if (!request) return;
    if (account === null) holdConnect(request);
    else if (account) dropConnect();
  }, [account, request]);

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('account.connectApp.title')} shortTitle={t('account.title')} />
      <h1 className={`${heading} text-2xl md:sr-only`}>{t('account.connectApp.title')}</h1>
      {!request ? (
        <Panel>
          <p role="alert">{t('account.connectApp.badLink')}</p>
          <Link to="/account" className={`${button} text-center`}>
            {t('account.open')}
          </Link>
        </Panel>
      ) : account ? (
        <Confirm request={request} account={account} />
      ) : account === null ? (
        <>
          <p className="text-sm">{t('account.connectApp.signInFirst', { name: request.name })}</p>
          <AuthForms />
        </>
      ) : failed ? (
        <LoadError text={t('account.errors.failed')} onRetry={refresh} />
      ) : (
        <Skeleton label={t('account.loading')} />
      )}
    </main>
  );
}

const Panel = ({ children }: { children: ReactNode }) => (
  <div className="mx-auto flex w-full max-w-md flex-col md:my-auto">
    <section className={`${card} gap-4 p-5`}>{children}</section>
  </div>
);

function Confirm({ request, account }: { request: AppConnectRequest; account: AccountView }) {
  const { t } = useTranslation();
  const authorize = useAuthorizeApp();
  const leave = useLeaveAccount();
  const busy = authorize.isPending || leave.isPending;
  const error = authorize.error ?? leave.error;
  return (
    <Panel>
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-xs text-muted">{t('account.connectApp.computer')}</dt>
          <dd className="font-semibold wrap-anywhere">{request.name}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{t('account.connectApp.account')}</dt>
          <dd className="font-semibold wrap-anywhere">{accountName(account)}</dd>
        </div>
      </dl>
      <p className="text-sm">{t('account.connectApp.what')}</p>
      <p className="text-sm text-muted">{t('account.connectApp.onlyYou')}</p>
      {error && (
        <p className="text-sm text-danger" role="alert">
          {t(errorKey(error, VERIFY_ERRORS))}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Link to="/" className={`${button} text-center`}>
          {t('account.connectApp.cancel')}
        </Link>
        <button
          type="button"
          className={primaryButton}
          disabled={busy}
          onClick={() => authorize.mutate(request)}
        >
          {t(authorize.isPending ? 'account.connectApp.connecting' : 'account.connectApp.connect')}
        </button>
      </div>
      <button
        type="button"
        className={`${tapArea} self-center text-sm text-muted underline underline-offset-4 hover:text-ink`}
        disabled={busy}
        onClick={() => leave.mutate(false)}
      >
        {t('account.connectApp.otherAccount')}
      </button>
    </Panel>
  );
}
