import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { EMAIL_LINK_ERRORS, errorKey, VERIFY_ERRORS, type ErrorKeys } from '../account/account.js';
import { confirmEmailChange, verifyEmail } from '../account/api.js';
import { ACCOUNT_KEY } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';
import { card, heading, primaryButton } from '../components/ui.js';

export function VerifyEmailPage() {
  const { token } = useSearch({ from: '/account/verify' });
  return (
    <MailLinkPage
      token={token}
      run={verifyEmail}
      errors={VERIFY_ERRORS}
      titleKey="account.verifyTitle"
      doneKey="account.verifyDone"
    />
  );
}

export function ConfirmEmailPage() {
  const { token } = useSearch({ from: '/account/email' });
  return (
    <MailLinkPage
      token={token}
      run={confirmEmailChange}
      errors={EMAIL_LINK_ERRORS}
      titleKey="account.emailChangeTitle"
      doneKey="account.emailChangeDone"
    />
  );
}

interface MailLinkProps {
  token: string | undefined;
  run: (token: string) => Promise<unknown>;
  errors: ErrorKeys;
  titleKey: string;
  doneKey: string;
}

function MailLinkPage({ token, run, errors, titleKey, doneKey }: MailLinkProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  // A query, not an effect: the link works once, so the request must not run twice.
  const query = useQuery({
    queryKey: ['mailLink', titleKey, token],
    queryFn: async () => {
      await run(token!);
      void queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });
      return true;
    },
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  const error = !token
    ? 'account.errors.linkExpired'
    : query.isError && errorKey(query.error, errors);

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader
        title={
          <>
            <span className="md:hidden">{t('account.title')}</span>
            <span className="max-md:hidden">{t(titleKey)}</span>
          </>
        }
      />
      <h1 className={`${heading} text-2xl md:sr-only`}>{t(titleKey)}</h1>
      <div className="flex w-full max-w-md flex-col gap-3">
        <section className={`${card} p-5`}>
          <p role={error ? 'alert' : 'status'} className={error ? 'text-danger' : undefined}>
            {error ? t(error) : query.isSuccess ? t(doneKey) : t('account.verifying')}
          </p>
          {error && error !== 'account.errors.verifySignIn' && (
            <p className="text-sm text-muted">{t('account.verifyAgain')}</p>
          )}
          <Link to="/account" className={`${primaryButton} text-center`}>
            {t('account.open')}
          </Link>
        </section>
      </div>
    </main>
  );
}
