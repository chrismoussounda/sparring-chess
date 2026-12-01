import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, createPlayer } from '../players/api.js';
import { setDevice } from '../players/device.js';
import { primaryButton } from './ui.js';

const ERRORS: Record<number, string> = {
  400: 'onboarding.invalid',
  404: 'onboarding.unknown',
  429: 'onboarding.busy',
  502: 'onboarding.busy',
};

export function UsernameForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const start = useMutation({
    mutationFn: createPlayer,
    onSuccess: ({ player, token }) => {
      if (token) setDevice({ username: player.username, token });
      void navigate({ to: '/u/$username', params: { username: player.username } });
    },
  });
  const error = start.error
    ? (ERRORS[start.error instanceof ApiError ? start.error.status : 0] ?? 'onboarding.failed')
    : null;

  return (
    <form
      className="flex w-full max-w-sm flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (username.trim()) start.mutate(username.trim());
      }}
    >
      <label htmlFor="username" className="text-sm font-semibold">
        {t('onboarding.label')}
      </label>
      <div className="flex gap-2">
        <input
          id="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="mchris105"
          autoCapitalize="none"
          autoComplete="username"
          spellCheck={false}
          aria-describedby="username-help"
          className="min-w-0 flex-1 rounded-md border border-stone-300 bg-white px-3 py-2 dark:border-stone-700 dark:bg-stone-900"
        />
        <button type="submit" className={primaryButton} disabled={start.isPending}>
          {start.isPending ? t('onboarding.checking') : t('onboarding.start')}
        </button>
      </div>
      <p id="username-help" className="text-sm text-stone-500" role={error ? 'alert' : undefined}>
        {error ? t(error) : t('onboarding.help')}
      </p>
    </form>
  );
}
