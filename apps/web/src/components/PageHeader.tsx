import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setPrefs, usePrefs } from '../prefs.js';

const SettingsSheet = lazy(() =>
  import('./SettingsSheet.js').then((m) => ({ default: m.SettingsSheet })),
);

export function PageHeader({ title }: { title: string }) {
  const { t } = useTranslation();
  const { sound } = usePrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const iconButton =
    'rounded-md p-1 text-lg leading-none hover:bg-stone-200 dark:hover:bg-stone-800';
  return (
    <div className="flex items-center gap-3">
      <Link to="/" className="text-lg font-bold">
        Sparring
      </Link>
      <span className="ml-auto truncate text-sm text-stone-500">{title}</span>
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
