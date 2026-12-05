import { PASSWORD_MIN } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorKey, LINK_ERRORS } from '../account/account.js';
import { resetPassword } from '../account/api.js';
import { ACCOUNT_KEY } from '../account/useAccount.js';
import { PageHeader } from '../components/PageHeader.js';
import { field, primaryButton } from '../components/ui.js';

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

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('account.title')} />
      <h1 className="text-xl font-bold">{t('account.resetTitle')}</h1>
      <form
        className="flex flex-col gap-3"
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
        <p id={`${id}-help`} className="text-sm text-stone-500" role={error ? 'alert' : undefined}>
          {error ? (
            <span className="text-red-600 dark:text-red-400">{t(error)}</span>
          ) : (
            t('account.passwordHelp', { count: PASSWORD_MIN })
          )}
        </p>
        <button type="submit" className={primaryButton} disabled={!token || reset.isPending}>
          {reset.isPending ? t('account.sending') : t('account.resetSubmit')}
        </button>
      </form>
      {error && (
        <Link to="/account" className="self-center text-sm underline underline-offset-4">
          {t('account.resetAgain')}
        </Link>
      )}
    </main>
  );
}
