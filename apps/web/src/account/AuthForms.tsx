import { PASSWORD_MIN } from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { choice, field, primaryButton } from '../components/ui.js';
import { errorKey, SIGN_IN_ERRORS, SIGN_UP_ERRORS } from './account.js';
import { requestReset, signIn, signUp } from './api.js';
import { ProviderLinks } from './ProviderLinks.js';
import { useAccount } from './useAccount.js';

type Mode = 'signIn' | 'signUp' | 'forgot';

export function AuthForms() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('signIn');
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('account.intro')}</p>
      {mode === 'forgot' ? (
        <ForgotForm onBack={() => setMode('signIn')} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={t('account.title')}>
            {(['signIn', 'signUp'] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={choice}
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
              >
                {t(`account.${m}`)}
              </button>
            ))}
          </div>
          <PasswordForm key={mode} mode={mode} onForgot={() => setMode('forgot')} />
          <ProviderLinks signedIn={false} />
        </>
      )}
    </div>
  );
}

function PasswordForm({ mode, onForgot }: { mode: 'signIn' | 'signUp'; onForgot: () => void }) {
  const { t, i18n } = useTranslation();
  const { signedIn } = useAccount();
  const id = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const submit = useMutation({
    mutationFn: () =>
      mode === 'signUp' ? signUp(email, password, i18n.language) : signIn(email, password),
    onSuccess: signedIn,
  });
  const error = submit.error
    ? errorKey(submit.error, mode === 'signUp' ? SIGN_UP_ERRORS : SIGN_IN_ERRORS)
    : null;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit.mutate();
      }}
    >
      <label className="text-sm font-semibold" htmlFor={`${id}-email`}>
        {t('account.email')}
      </label>
      <input
        id={`${id}-email`}
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        className={field}
      />
      <label className="text-sm font-semibold" htmlFor={`${id}-password`}>
        {t('account.password')}
      </label>
      <input
        id={`${id}-password`}
        type="password"
        required
        minLength={mode === 'signUp' ? PASSWORD_MIN : undefined}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
        aria-describedby={`${id}-help`}
        className={field}
      />
      <p id={`${id}-help`} className="text-sm text-stone-500" role={error ? 'alert' : undefined}>
        {error ? (
          <span className="text-red-600 dark:text-red-400">{t(error)}</span>
        ) : mode === 'signUp' ? (
          t('account.passwordHelp', { count: PASSWORD_MIN })
        ) : null}
      </p>
      <button type="submit" className={primaryButton} disabled={submit.isPending}>
        {submit.isPending ? t('account.sending') : t(`account.${mode}Submit`)}
      </button>
      {mode === 'signIn' && (
        <button
          type="button"
          className="self-center text-sm text-stone-500 underline underline-offset-4"
          onClick={onForgot}
        >
          {t('account.forgot')}
        </button>
      )}
    </form>
  );
}

function ForgotForm({ onBack }: { onBack: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [email, setEmail] = useState('');
  const send = useMutation({ mutationFn: () => requestReset(email, i18n.language) });
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <h2 className="font-semibold">{t('account.forgotTitle')}</h2>
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('account.forgotHelp')}</p>
      <label className="text-sm font-semibold" htmlFor={`${id}-email`}>
        {t('account.email')}
      </label>
      <input
        id={`${id}-email`}
        type="email"
        required
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        className={field}
      />
      <p className="text-sm" role="status">
        {send.isSuccess ? t('account.forgotSent') : send.error ? t(errorKey(send.error, {})) : null}
      </p>
      <button type="submit" className={primaryButton} disabled={send.isPending}>
        {send.isPending ? t('account.sending') : t('account.forgotSubmit')}
      </button>
      <button
        type="button"
        className="self-center text-sm text-stone-500 underline underline-offset-4"
        onClick={onBack}
      >
        {t('account.backToSignIn')}
      </button>
    </form>
  );
}
