import { PASSWORD_MIN, type AccountView } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { button, field, primaryButton } from '../components/ui.js';
import { errorKey, PASSWORD_ERRORS, SIGN_IN_AGAIN } from './account.js';
import { changePassword, type Provider } from './api.js';
import { SignInAgain } from './SignInAgain.js';
import { ACCOUNT_KEY } from './useAccount.js';

export function PasswordChange({
  hasPassword,
  providers,
}: {
  hasPassword: boolean;
  providers: Provider[];
}) {
  const { t } = useTranslation();
  const id = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const save = useMutation({
    mutationFn: () => changePassword(password, hasPassword ? current : undefined),
    onSuccess: () => {
      setOpen(false);
      setCurrent('');
      setPassword('');
      queryClient.setQueryData<AccountView | null>(
        ACCOUNT_KEY,
        (view) => view && { ...view, hasPassword: true },
      );
    },
  });
  const error = save.error ? errorKey(save.error, PASSWORD_ERRORS) : null;
  const close = () => {
    setOpen(false);
    save.reset();
  };

  if (!open) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">{t(hasPassword ? 'account.passwordSet' : 'account.noPassword')}</p>
          <button
            type="button"
            className={`${button} shrink-0`}
            onClick={() => {
              save.reset();
              setOpen(true);
            }}
          >
            {t(hasPassword ? 'account.changePassword' : 'account.addPassword')}
          </button>
        </div>
        {save.isSuccess && (
          <p className="text-xs text-muted" role="status">
            {t('account.passwordSaved')}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      {hasPassword && (
        <>
          <label className="text-sm font-semibold" htmlFor={`${id}-current`}>
            {t('account.currentPassword')}
          </label>
          <input
            id={`${id}-current`}
            type="password"
            required
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            className={field}
          />
        </>
      )}
      <label className="text-sm font-semibold" htmlFor={`${id}-new`}>
        {t('account.newPassword')}
      </label>
      <input
        id={`${id}-new`}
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
          t('account.passwordChangeHelp', { count: PASSWORD_MIN })
        )}
      </p>
      {error === SIGN_IN_AGAIN && <SignInAgain providers={providers} />}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={close}>
          {t('dialog.cancel')}
        </button>
        <button type="submit" className={primaryButton} disabled={save.isPending}>
          {t(save.isPending ? 'account.savingPassword' : 'account.savePassword')}
        </button>
      </div>
    </form>
  );
}
