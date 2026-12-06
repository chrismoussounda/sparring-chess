import { useMutation } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { button, field, primaryButton } from '../components/ui.js';
import { EMAIL_ERRORS, errorKey, SIGN_IN_AGAIN } from './account.js';
import { changeEmail, type Provider } from './api.js';
import { SignInAgain } from './SignInAgain.js';

/** The new address takes over only once its link is opened, so the account is left as it is. */
export function EmailChange({
  hasEmail,
  hasPassword,
  providers,
  lead,
}: {
  hasEmail: boolean;
  hasPassword: boolean;
  providers: Provider[];
  lead: ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [current, setCurrent] = useState('');
  const send = useMutation({
    mutationFn: (to: string) => changeEmail(to, i18n.language, hasPassword ? current : undefined),
    onSuccess: () => {
      setOpen(false);
      setEmail('');
      setCurrent('');
    },
  });
  const error = send.error ? errorKey(send.error, EMAIL_ERRORS) : null;
  const close = () => {
    setOpen(false);
    send.reset();
  };

  if (!open) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          {lead}
          <button
            type="button"
            className={`${button} shrink-0`}
            onClick={() => {
              send.reset();
              setOpen(true);
            }}
          >
            {t(hasEmail ? 'account.changeEmail' : 'account.addEmail')}
          </button>
        </div>
        {send.isSuccess && (
          <p className="text-xs text-muted" role="status">
            {t(hasEmail ? 'account.emailLinkSent' : 'account.emailLinkSentNew', {
              email: send.variables,
            })}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      className="flex flex-col items-stretch gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate(email.trim());
      }}
    >
      <div className="self-start">{lead}</div>
      <label className="text-sm font-semibold" htmlFor={`${id}-email`}>
        {t('account.newEmail')}
      </label>
      <input
        id={`${id}-email`}
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="email"
        aria-describedby={`${id}-help`}
        className={field}
      />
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
      <p id={`${id}-help`} className="text-sm text-muted" role={error ? 'alert' : undefined}>
        {error ? (
          <span className="text-danger">{t(error)}</span>
        ) : (
          t(hasEmail ? 'account.emailChangeHelp' : 'account.emailAddHelp')
        )}
      </p>
      {error === SIGN_IN_AGAIN && <SignInAgain providers={providers} />}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={button} onClick={close}>
          {t('dialog.cancel')}
        </button>
        <button type="submit" className={primaryButton} disabled={send.isPending}>
          {t(send.isPending ? 'account.sendingEmailLink' : 'account.sendEmailLink')}
        </button>
      </div>
    </form>
  );
}
