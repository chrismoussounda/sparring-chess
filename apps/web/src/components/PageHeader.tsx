import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { setPrefs, usePrefs } from '../prefs.js';

const SettingsSheet = lazy(() =>
  import('./SettingsSheet.js').then((m) => ({ default: m.SettingsSheet })),
);

export function PageHeader({ title }: { title: ReactNode }) {
  const { t } = useTranslation();
  const { sound } = usePrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const iconButton = 'rounded-md p-1 text-lg leading-none hover:bg-soft';
  return (
    <div className="flex items-center gap-3">
      <Link to="/" className="font-serif text-xl font-semibold md:hidden">
        Sparring
      </Link>
      <span className="ml-auto truncate text-sm text-muted md:mr-auto md:ml-0 md:font-serif md:text-2xl md:font-medium md:text-ink">
        {title}
      </span>
      <button
        type="button"
        className={iconButton}
        aria-pressed={!sound}
        aria-label={t('settings.mute')}
        title={t('settings.mute')}
        onClick={() => setPrefs({ sound: !sound })}
      >
        <span aria-hidden>{sound ? '🔊' : '🔇'}</span>
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t('settings.open')}
        title={t('settings.open')}
        onClick={() => setSettingsOpen(true)}
      >
        <span aria-hidden>⚙️</span>
      </button>
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsSheet onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
