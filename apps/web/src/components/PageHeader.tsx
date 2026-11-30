import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { setPrefs, usePrefs } from '../prefs.js';

export function PageHeader({ title }: { title: string }) {
  const { t } = useTranslation();
  const { sound } = usePrefs();
  return (
    <div className="flex items-center gap-3">
      <Link to="/" className="text-lg font-bold">
        Sparring
      </Link>
      <span className="ml-auto truncate text-sm text-stone-500">{title}</span>
      <button
        type="button"
        className="rounded-md p-1 text-lg leading-none hover:bg-stone-200 dark:hover:bg-stone-800"
        aria-pressed={!sound}
        aria-label={t('settings.mute')}
        title={t('settings.mute')}
        onClick={() => setPrefs({ sound: !sound })}
      >
        <span aria-hidden>{sound ? '🔊' : '🔇'}</span>
      </button>
    </div>
  );
}
