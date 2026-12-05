import {
  SCOUT_DEPTHS,
  SCOUT_SOURCES,
  scoutRequestSchema,
  type ScoutDepth,
  type ScoutSource,
} from '@sparring/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../components/PageHeader.js';
import { choice, primaryButton } from '../components/ui.js';
import { UsernameForm } from '../components/UsernameForm.js';
import { ApiError } from '../players/api.js';
import { useDevice } from '../players/device.js';
import { requestScout } from '../scouts/api.js';

export function ScoutPage() {
  const { t } = useTranslation();
  const search = useSearch({ from: '/scout' });
  const navigate = useNavigate();
  const device = useDevice();
  const usernameId = useId();
  const [source, setSource] = useState<ScoutSource>(search.source ?? 'chesscom');
  const [username, setUsername] = useState(search.username ?? '');
  const [depth, setDepth] = useState<ScoutDepth>('standard');
  const [invalid, setInvalid] = useState(false);
  const scout = useMutation({
    mutationFn: requestScout,
    onSuccess: (view) => void navigate({ to: '/scout/$id', params: { id: view.id } }),
  });
  const error = invalid
    ? t('scout.invalid')
    : scout.error
      ? t(
          scout.error instanceof ApiError && scout.error.status === 400
            ? 'scout.invalid'
            : 'scout.requestFailed',
        )
      : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-2xl md:max-w-none md:px-8 flex-col gap-4 px-4 py-4">
      <PageHeader title={t('scout.title')} />
      <h1 className="text-xl font-bold">{t('scout.title')}</h1>
      <p className="text-sm text-stone-600 dark:text-stone-400">{t('scout.intro')}</p>
      {!device ? (
        <section className="flex flex-col gap-3">
          <p>{t('scout.needDevice')}</p>
          <UsernameForm />
        </section>
      ) : (
        <form
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            const request = scoutRequestSchema.safeParse({ source, username, depth });
            setInvalid(!request.success);
            if (request.success) scout.mutate(request.data);
          }}
        >
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{t('scout.site')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {SCOUT_SOURCES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className={choice}
                  aria-pressed={source === s}
                  onClick={() => setSource(s)}
                >
                  {t(`sources.${s}`)}
                </button>
              ))}
            </div>
          </fieldset>

          <label htmlFor={usernameId} className="flex flex-col gap-2 text-sm font-semibold">
            {t('scout.username')}
            <input
              id={usernameId}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setInvalid(false);
              }}
              placeholder={t('scout.usernamePlaceholder')}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={invalid}
              className="rounded-md border border-stone-300 bg-white px-3 py-2 font-normal aria-invalid:border-red-500 dark:border-stone-700 dark:bg-stone-900"
            />
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{t('scout.depth')}</legend>
            <div className="grid grid-cols-3 gap-2">
              {SCOUT_DEPTHS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`${choice} px-1`}
                  aria-pressed={depth === d}
                  onClick={() => setDepth(d)}
                >
                  {t(`scout.depths.${d}`)}
                </button>
              ))}
            </div>
            <p className="text-sm text-stone-600 dark:text-stone-400">
              {t(`scout.depthHints.${depth}`)}
            </p>
          </fieldset>

          {error && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {error}
            </p>
          )}
          <button type="submit" className={primaryButton} disabled={scout.isPending}>
            {t('scout.submit')}
          </button>
        </form>
      )}
    </main>
  );
}
