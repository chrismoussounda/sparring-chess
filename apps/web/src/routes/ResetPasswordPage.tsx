import { PASSWORD_MIN } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey, LINK_ERRORS } from '../account/account.js';
import { resetPassword } from '../account/api.js';
import { ACCOUNT_KEY } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';
import { card, field, heading, primaryButton } from '../components/ui.js';

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token } = useSearch({ from: '/account/reset' });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const id = useId();
  const [password, setPassword] = useState('');
  const reset = useMutation({
    mutationFn: () => resetPassword(token!, password),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });
      void navigate({ to: '/account' });
    },
  });
  const error = !token
    ? 'account.errors.linkExpired'
    : reset.error
      ? errorKey(reset.error, LINK_ERRORS)
      : null;

  const expired = error === 'account.errors.linkExpired';

  return (
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader
        title={
          <>
            <span className="md:hidden">{t('account.title')}</span>
            <span className="max-md:hidden">{t('account.resetTitle')}</span>
          </>
        }
      />
      <h1 className={`${heading} text-2xl md:sr-only`}>{t('account.resetTitle')}</h1>
      <div className="flex w-full max-w-md flex-col gap-3">
        {expired ? (
          <section className={`${card} p-5`}>
            <p role="alert" className="text-danger">
              {t(error)}
            </p>
            <Link to="/account" className={`${primaryButton} text-center`}>
              {t('account.resetAgain')}
            </Link>
          </section>
        ) : (
          <form
            className={`${card} p-5`}
            onSubmit={(event) => {
              event.preventDefault();
              if (token) reset.mutate();
            }}
          >
            <label className="text-sm font-semibold" htmlFor={`${id}-password`}>
              {t('account.newPassword')}
            </label>
            <input
              id={`${id}-password`}
              type="password"
              required
              minLength={PASSWORD_MIN}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              aria-describedby={`${id}-help`}
              className={field}
            />
            <p id={`${id}-help`} className="text-sm text-muted" role={error ? 'alert' : undefined}>
              {error ? (
                <span className="text-danger">{t(error)}</span>
              ) : (
                t('account.passwordHelp', { count: PASSWORD_MIN })
              )}
            </p>
            <button type="submit" className={primaryButton} disabled={reset.isPending}>
              {reset.isPending ? t('account.sending') : t('account.resetSubmit')}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
