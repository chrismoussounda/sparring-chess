import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { verifyEmail } from '../account/api.js';
import { ACCOUNT_KEY } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';
import { card, heading, primaryButton } from '../components/ui.js';

export function VerifyEmailPage() {
  const { t } = useTranslation();
  const { token } = useSearch({ from: '/account/verify' });
  const queryClient = useQueryClient();
  // A query, not an effect: the link works once, so the request must not run twice.
  const verify = useQuery({
    queryKey: ['verifyEmail', token],
    queryFn: async () => {
      await verifyEmail(token!);
      void queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });
      return true;
    },
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const failed = !token || verify.isError;

  return (
    <main className="flex min-h-dvh flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('account.title')} />
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:items-start lg:gap-6">
        <h1 className={`${heading} text-2xl md:text-3xl`}>{t('account.verifyTitle')}</h1>
        <section className={`${card} p-5`}>
          <p role={failed ? 'alert' : 'status'} className={failed ? 'text-danger' : undefined}>
            {failed
              ? t('account.errors.linkExpired')
              : verify.isSuccess
                ? t('account.verifyDone')
                : t('account.verifying')}
          </p>
          {failed && <p className="text-sm text-muted">{t('account.verifyAgain')}</p>}
          <Link to="/account" className={`${primaryButton} text-center`}>
            {t('account.open')}
          </Link>
        </section>
      </div>
    </main>
  );
}
