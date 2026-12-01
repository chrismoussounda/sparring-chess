import { SUPPORTED_LANGUAGES } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { fetchHealth } from '../api.js';
import { UsernameForm } from '../components/UsernameForm.js';
import { button, primaryButton } from '../components/ui.js';
import { DrillLinks } from '../openings/DrillLinks.js';
import { useDue } from '../openings/useDue.js';
import { setDevice, useDevice } from '../players/device.js';

type ServerState = 'checking' | 'ok' | 'degraded' | 'offline';

const dotColor: Record<ServerState, string> = {
  checking: 'bg-stone-400',
  ok: 'bg-emerald-500',
  degraded: 'bg-amber-500',
  offline: 'bg-red-500',
};

function useServerState(): ServerState {
  const [state, setState] = useState<ServerState>('checking');
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((health) => setState(health.status))
      .catch(() => {
        if (!controller.signal.aborted) setState('offline');
      });
    return () => controller.abort();
  }, []);
  return state;
}

export function HomePage() {
  const { t, i18n } = useTranslation();
  const server = useServerState();
  const device = useDevice();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 px-4">
      <h1 className="text-4xl font-bold tracking-tight">Sparring</h1>
      <p className="text-center text-lg text-stone-600 dark:text-stone-400">{t('tagline')}</p>

      {device ? (
        <section className="flex w-full max-w-sm flex-col items-center gap-3 rounded-lg border border-stone-300 p-4 dark:border-stone-700">
          <p className="text-sm text-stone-500">
            {t('home.signedAs', { username: device.username })}
          </p>
          <Link
            to="/u/$username"
            params={{ username: device.username }}
            className={`${primaryButton} w-full text-center`}
          >
            {t('home.myGames')}
          </Link>
          <Link
            to="/openings"
            search={{ color: 'white' }}
            className={`${button} w-full text-center`}
          >
            {t('home.openings')}
          </Link>
          <HomeDrills />
          <button
            type="button"
            className="text-xs text-stone-500 underline underline-offset-4"
            onClick={() => {
              if (window.confirm(t('home.forgetConfirm', { username: device.username }))) {
                setDevice(null);
              }
            }}
          >
            {t('home.forget')}
          </button>
        </section>
      ) : (
        <UsernameForm />
      )}

      <Link
        to="/play"
        className="rounded-lg bg-stone-900 px-6 py-3 font-semibold text-stone-50 hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
      >
        {t('home.play')}
      </Link>
      <Link to="/board" className="text-sm underline underline-offset-4">
        {t('home.board')}
      </Link>

      <div className="flex gap-2" role="group" aria-label={t('language')}>
        {SUPPORTED_LANGUAGES.map((lng) => (
          <button
            key={lng}
            type="button"
            onClick={() => void i18n.changeLanguage(lng)}
            aria-pressed={i18n.language === lng}
            className="rounded-md border border-stone-300 px-3 py-1 text-sm uppercase aria-pressed:bg-stone-900 aria-pressed:text-stone-50 dark:border-stone-700 dark:aria-pressed:bg-stone-100 dark:aria-pressed:text-stone-900"
          >
            {lng}
          </button>
        ))}
      </div>

      <p className="flex items-center gap-2 text-sm text-stone-500" aria-live="polite">
        <span className={`size-2 rounded-full ${dotColor[server]}`} aria-hidden="true" />
        {t('server.status', { status: t(`server.${server}`) })}
      </p>
    </main>
  );
}

function HomeDrills() {
  const { t } = useTranslation();
  const due = useDue();
  if (!due) return null;
  return (['white', 'black'] as const)
    .filter((color) => due[color].total > 0)
    .map((color) => (
      <div key={color} className="flex w-full flex-col gap-1">
        <p className="text-xs text-stone-500">{t(`repertoire.colors.${color}`)}</p>
        <DrillLinks color={color} counts={due[color]} />
      </div>
    ));
}
