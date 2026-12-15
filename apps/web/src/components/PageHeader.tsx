import { Link } from '@tanstack/react-router';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from './Logo.js';
import { lazyNamed } from '../lazyNamed.js';
import { setPrefs, usePrefs } from '../prefs.js';
import { setMenuOpen, useBoardScreen } from './boardMode.js';

const SettingsSheet = lazyNamed(() => import('./SettingsSheet.js'), 'SettingsSheet');

const GEAR =
  'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1';
const SPEAKER = 'M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13';
const MUTED = 'M11 5 6 9H3v6h3l5 4zM16 9l6 6M22 9l-6 6';
const MENU = 'M4 6h16M4 12h16M4 18h16';

function Glyph({ path }: { path: string }) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

export function PageHeader({ title, shortTitle }: { title: ReactNode; shortTitle?: string }) {
  const { t } = useTranslation();
  const { sound } = usePrefs();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const bare = useBoardScreen();
  useEffect(() => {
    if (typeof title !== 'string') return;
    const before = document.title;
    document.title = `${title} · Sparring`;
    return () => {
      document.title = before;
    };
  }, [title]);
  const iconButton =
    'grid size-10 shrink-0 place-items-center rounded-xl text-muted hover:bg-soft hover:text-ink';
  return (
    <div className="flex items-center gap-2 md:gap-3">
      {bare ? (
        <button
          type="button"
          className={`${iconButton} -ml-2`}
          aria-label={t('nav.menu')}
          title={t('nav.menu')}
          onClick={() => setMenuOpen(true)}
        >
          <Glyph path={MENU} />
        </button>
      ) : (
        <Link to="/" className="flex shrink-0 items-center gap-2 text-xl font-semibold md:hidden">
          <Logo className="size-7" />
          Sparring
        </Link>
      )}
      <span className="ml-auto line-clamp-2 min-w-0 wrap-anywhere text-right text-sm leading-tight text-muted md:mr-auto md:ml-0 md:truncate md:text-left md:text-2xl md:leading-normal md:font-semibold md:text-ink">
        {shortTitle === undefined ? (
          title
        ) : (
          <>
            <span className="md:hidden">{shortTitle}</span>
            <span className="max-md:hidden">{title}</span>
          </>
        )}
      </span>
      <button
        type="button"
        className={iconButton}
        aria-pressed={!sound}
        aria-label={t('settings.mute')}
        title={t('settings.mute')}
        onClick={() => setPrefs({ sound: !sound })}
      >
        <Glyph path={sound ? SPEAKER : MUTED} />
      </button>
      <button
        type="button"
        className={iconButton}
        aria-label={t('settings.open')}
        title={t('settings.open')}
        onClick={() => setSettingsOpen(true)}
      >
        <Glyph path={GEAR} />
      </button>
      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsSheet onClose={() => setSettingsOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
