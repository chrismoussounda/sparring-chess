import { SUPPORTED_LANGUAGES } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchHealth } from './api.js';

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

export function App() {
  const { t, i18n } = useTranslation();
  const server = useServerState();

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-stone-50 px-4 text-stone-900 dark:bg-stone-950 dark:text-stone-100">
      <h1 className="text-4xl font-bold tracking-tight">Sparring</h1>
      <p className="text-center text-lg text-stone-600 dark:text-stone-400">{t('tagline')}</p>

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
        {t('status.label')}: {t(`status.${server}`)}
      </p>
    </main>
  );
}
