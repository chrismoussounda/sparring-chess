import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { verifyEmail } from '../account/api.js';
import { ACCOUNT_KEY } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';
import { primaryButton } from '../components/ui.js';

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
    <main className="mx-auto flex min-h-dvh w-full max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('account.title')} />
      <h1 className="text-xl font-bold">{t('account.verifyTitle')}</h1>
      <p role={failed ? 'alert' : 'status'}>
        {failed
          ? t('account.errors.linkExpired')
          : verify.isSuccess
            ? t('account.verifyDone')
            : t('account.verifying')}
      </p>
      {failed && <p className="text-sm text-stone-500">{t('account.verifyAgain')}</p>}
      <Link to="/account" className={`${primaryButton} text-center`}>
        {t('account.open')}
      </Link>
    </main>
  );
}
