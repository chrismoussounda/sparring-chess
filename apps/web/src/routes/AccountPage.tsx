import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { oauthNotice, PROVIDER_NAMES } from '../account/account.js';
import { AccountDetails } from '../account/AccountDetails.js';
import { AuthForms } from '../account/AuthForms.js';
import { useAccount } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';

export function AccountPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: '/account' });
  const { account, failed } = useAccount();
  const notice = oauthNotice(search);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('account.title')} />
      <h1 className="text-xl font-bold">{t('account.title')}</h1>
      {notice && (
        <p
          className={`rounded-md p-3 text-sm ${notice.ok ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300'}`}
          role={notice.ok ? 'status' : 'alert'}
        >
          {t(notice.key, { provider: PROVIDER_NAMES[notice.provider] })}
        </p>
      )}
      {account ? (
        <AccountDetails account={account} />
      ) : account === null ? (
        <AuthForms />
      ) : failed ? (
        <p className="text-sm text-red-600 dark:text-red-400">{t('account.errors.failed')}</p>
      ) : (
        <p className="text-sm text-stone-500">{t('account.loading')}</p>
      )}
      <Link to="/" className="self-center text-sm underline underline-offset-4">
        {t('account.home')}
      </Link>
    </main>
  );
}
