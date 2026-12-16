import { useMutation } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, createPlayer } from '../players/api.js';
import { setDevice } from '../players/device.js';
import { field, primaryButton } from './ui.js';

const ERRORS: Record<number, string> = {
  400: 'onboarding.invalid',
  404: 'onboarding.unknown',
  429: 'onboarding.busy',
  502: 'onboarding.busy',
};

export function UsernameForm() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const start = useMutation({
    // The player's page loads before the device signs in, so home never shows itself signed in on the way.
    mutationFn: async (name: string) => {
      const created = await createPlayer({ username: name });
      await router
        .preloadRoute({ to: '/u/$handle', params: { handle: created.player.handle } })
        .catch(() => undefined);
      return created;
    },
    onSuccess: ({ player, token }) => {
      if (token) setDevice({ username: player.handle, token });
      void navigate({ to: '/u/$handle', params: { handle: player.handle } });
    },
  });
  const error = start.error
    ? (ERRORS[start.error instanceof ApiError ? start.error.status : 0] ?? 'onboarding.failed')
    : null;

  return (
    <form
      className="@container flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (username.trim()) start.mutate(username.trim());
      }}
    >
      <label htmlFor="username" className="text-sm font-semibold">
        {t('onboarding.label')}
      </label>
      <div className="flex flex-col gap-2 @[18rem]:flex-row">
        <input
          id="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder={t('onboarding.placeholder')}
          autoCapitalize="none"
          autoComplete="username"
          spellCheck={false}
          aria-describedby="username-help"
          className={`${field} min-w-0 flex-1`}
        />
        <button type="submit" className={primaryButton} disabled={start.isPending}>
          {start.isPending ? t('onboarding.checking') : t('onboarding.start')}
        </button>
      </div>
      <p id="username-help" className="text-sm text-muted" role={error ? 'alert' : undefined}>
        {error ? t(error) : t('onboarding.help')}
      </p>
    </form>
  );
}
