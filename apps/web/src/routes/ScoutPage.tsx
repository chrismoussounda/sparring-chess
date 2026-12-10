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
import { Segmented } from '../components/controls/Segmented.js';
import { card, field, primaryButton } from '../components/ui.js';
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
    <main className="flex grow flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <PageHeader title={t('scout.title')} />
      <h1 className="sr-only">{t('scout.title')}</h1>
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 lg:my-auto lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] lg:items-center lg:gap-12">
        <p className="text-muted lg:text-2xl lg:leading-snug lg:font-semibold lg:text-balance lg:text-ink">
          {t('scout.intro')}
        </p>
        {!device ? (
          <section className={`${card} p-5`}>
            <p className="text-sm">{t('scout.needDevice')}</p>
            <UsernameForm />
          </section>
        ) : (
          <form
            className={`${card} gap-5 p-5`}
            onSubmit={(event) => {
              event.preventDefault();
              const request = scoutRequestSchema.safeParse({ source, username, depth });
              setInvalid(!request.success);
              if (request.success) scout.mutate(request.data);
            }}
          >
            <div className="flex flex-col gap-2">
              <p aria-hidden className="text-sm font-semibold">
                {t('scout.site')}
              </p>
              <Segmented
                label={t('scout.site')}
                value={source}
                options={SCOUT_SOURCES.map((s) => ({ value: s, label: t(`sources.${s}`) }))}
                onChange={setSource}
              />
            </div>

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
                className={`${field} font-normal aria-invalid:border-danger`}
              />
            </label>

            <div className="flex flex-col gap-2">
              <p aria-hidden className="text-sm font-semibold">
                {t('scout.depth')}
              </p>
              <Segmented
                label={t('scout.depth')}
                value={depth}
                options={SCOUT_DEPTHS.map((d) => ({ value: d, label: t(`scout.depths.${d}`) }))}
                onChange={setDepth}
              />
              <p className="text-sm text-muted">{t(`scout.depthHints.${depth}`)}</p>
            </div>

            {error && (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
            <button type="submit" className={primaryButton} disabled={scout.isPending}>
              {t('scout.submit')}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
