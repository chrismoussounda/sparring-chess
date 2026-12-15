import { PASSWORD_MIN } from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Segmented } from '../components/controls/Segmented.js';
import { card, field, primaryButton, tapArea } from '../components/ui.js';
import { errorKey, SIGN_IN_ERRORS, SIGN_UP_ERRORS } from './account.js';
import { requestReset, signIn, signUp } from './api.js';
import { ProviderLinks } from './ProviderLinks.js';
import { useAccount } from './useAccount.js';

type Mode = 'signIn' | 'signUp' | 'forgot';

export function AuthForms() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>('signIn');
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 lg:my-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] lg:items-center lg:gap-12">
      <p className="text-muted lg:text-2xl lg:leading-snug lg:font-semibold lg:text-balance lg:text-ink">
        {t('account.intro')}
      </p>
      <div className={`${card} gap-5 p-5`}>
        {mode === 'forgot' ? (
          <ForgotForm onBack={() => setMode('signIn')} />
        ) : (
          <>
            <Segmented
              label={t('account.title')}
              value={mode}
              options={(['signIn', 'signUp'] as const).map((m) => ({
                value: m,
                label: t(`account.${m}`),
              }))}
              onChange={setMode}
            />
            <PasswordForm key={mode} mode={mode} onForgot={() => setMode('forgot')} />
            <ProviderLinks signedIn={false} />
          </>
        )}
      </div>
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
      <p id={`${id}-help`} className="text-sm text-muted" role={error ? 'alert' : undefined}>
        {error ? (
          <span className="text-danger">{t(error)}</span>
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
          className={`${tapArea} self-center text-sm text-muted underline underline-offset-4 hover:text-ink`}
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
      <h2 className="text-lg font-semibold tracking-tight">{t('account.forgotTitle')}</h2>
      <p className="text-sm text-muted">{t('account.forgotHelp')}</p>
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
        className="self-center text-sm text-muted underline underline-offset-4 hover:text-ink"
        onClick={onBack}
      >
        {t('account.backToSignIn')}
      </button>
    </form>
  );
}
