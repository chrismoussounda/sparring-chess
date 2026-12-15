import { parsePlayerName, PLAYER_NAME_MAX } from '@sparring/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { placementQuery } from '../placement/api.js';
import { createPlayer } from '../players/api.js';
import { setDevice } from '../players/device.js';
import { field, primaryButton } from './ui.js';

export function NewPlayerForm() {
  const { t } = useTranslation();
  const id = useId();
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const start = useMutation({
    // The check's page and questions load before the device signs in, so home never shows
    // itself signed in on the way and the check's Start button is ready when it shows.
    mutationFn: async (value: string) => {
      const page = router.preloadRoute({ to: '/start' }).catch(() => undefined);
      const created = await createPlayer({ name: value, new: true });
      const { player, token } = created;
      if (token)
        void queryClient.prefetchQuery(
          placementQuery(player.handle, { username: player.handle, token }),
        );
      await page;
      return created;
    },
    onSuccess: ({ player, token }) => {
      if (token) setDevice({ username: player.handle, token });
      void navigate({ to: '/start' });
    },
  });
  const invalid = name.trim() !== '' && parsePlayerName(name) === null;
  const error = invalid ? 'newPlayer.invalid' : start.error ? 'onboarding.failed' : null;

  return (
    <form
      className="@container flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = parsePlayerName(name);
        if (parsed !== null) start.mutate(parsed);
      }}
    >
      <label htmlFor={`${id}-name`} className="text-sm font-semibold">
        {t('newPlayer.label')}
      </label>
      <div className="flex flex-col gap-2 @[18rem]:flex-row">
        <input
          id={`${id}-name`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('newPlayer.placeholder')}
          autoComplete="given-name"
          maxLength={PLAYER_NAME_MAX}
          aria-describedby={`${id}-help`}
          className={`${field} min-w-0 flex-1`}
        />
        <button type="submit" className={primaryButton} disabled={start.isPending || invalid}>
          {start.isPending ? t('newPlayer.creating') : t('newPlayer.start')}
        </button>
      </div>
      <p id={`${id}-help`} className="text-sm text-muted" role={error ? 'alert' : undefined}>
        {error ? <span className="text-danger">{t(error)}</span> : t('newPlayer.help')}
      </p>
    </form>
  );
}
