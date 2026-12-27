import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from './Logo.js';
import { TrainingGuide } from '../training/TrainingGuide.js';
import { WhatsNew } from '../whatsNew/WhatsNew.js';
import { useDevice } from '../players/device.js';
import { useDesktop } from '../hooks/useMedia.js';
import { setMenuOpen, useBoardMode, useBoardScreen } from './boardMode.js';
import { isBoardPath, sectionOf, type Section } from './nav.js';

type NavLink = { to: string; params?: Record<string, string>; label: string };

const ICONS: Record<Section, string> = {
  home: 'M3 11 12 4l9 7v9h-6v-6H9v6H3z',
  play: 'M8 5v14l11-7z',
  train: 'M4 19V5h11l5 5v9zM9 13h6M9 16h4',
  progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
};

const SECTIONS: readonly Section[] = ['home', 'play', 'train', 'progress', 'account'];

function Icon({ path }: { path: string }) {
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

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const opening = useRouterState({ select: (s) => s.status === 'pending' });
  const [painted, setPainted] = useState(false);
  const device = useDevice();
  const username = device?.username;
  const active = sectionOf(path);
  const wide = useDesktop();
  const [unfolded, setUnfolded] = useState<{ section: Section | null; path: string } | null>(null);
  // Tied to its page: once the player goes to another one, that page's section is unfolded again.
  const shown = unfolded?.path === path ? unfolded.section : active;
  // The store is subscribed to only after the first paint, too late for a board screen's hold.
  const bare = useBoardScreen() || (!painted && !!device && isBoardPath(path));
  const menuOpen = useBoardMode((s) => s.menuOpen) && bare;

  useLayoutEffect(() => {
    if (!bare) return;
    document.documentElement.dataset.board = '';
    return () => void delete document.documentElement.dataset.board;
  }, [bare]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPainted(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  useEffect(() => setMenuOpen(false), [path]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [menuOpen]);

  const top: Record<Section, NavLink> = {
    home: { to: '/', label: t('nav.home') },
    play: { to: '/play', label: t('nav.play') },
    train: { to: '/puzzles', label: t('nav.train') },
    progress: username
      ? { to: '/u/$handle/progress', params: { handle: username }, label: t('nav.progress') }
      : { to: '/', label: t('nav.progress') },
    account: { to: '/account', label: t('nav.account') },
  };
  const subs: Partial<Record<Section, NavLink[]>> = {
    play: [
      { to: '/play', label: t('nav.newGame') },
      { to: '/board', label: t('nav.freeBoard') },
      { to: '/scout', label: t('nav.scout') },
    ],
    train: [
      { to: '/learn', label: t('nav.learn') },
      { to: '/review', label: t('nav.review') },
      { to: '/puzzles', label: t('nav.puzzles') },
      { to: '/openings', label: t('nav.openings') },
      { to: '/camp', label: t('nav.camp') },
      { to: '/endgames', label: t('nav.endgames') },
    ],
    ...(username && {
      progress: [
        { to: '/u/$handle/progress', params: { handle: username }, label: t('nav.overview') },
        { to: '/u/$handle', params: { handle: username }, label: t('nav.myGames') },
      ],
    }),
  };

  return (
    <div className="md:flex">
      {opening && (
        <div
          role="progressbar"
          aria-label={t('nav.opening')}
          className="fixed inset-x-0 top-0 z-[60] h-0.5 origin-left animate-route-wait bg-accent"
        />
      )}
      {menuOpen && (
        <div
          aria-hidden
          className="fixed inset-0 z-40 bg-black/40"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <nav
        aria-label={t('nav.label')}
        className={`fixed inset-x-0 bottom-0 z-50 grid-cols-5 border-t border-line bg-side px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 md:top-0 md:h-dvh md:w-58 md:flex-none md:flex-col md:gap-1 md:overflow-y-auto md:border-t-0 md:border-r md:px-3.5 md:pt-5 ${
          bare && !menuOpen ? 'hidden' : 'grid md:flex'
        } ${bare ? 'md:right-auto' : 'md:sticky'}`}
      >
        <Link
          to="/"
          className="hidden items-center gap-2.5 px-3 pb-4 text-2xl font-semibold text-ink md:flex"
        >
          <Logo />
          Sparring
        </Link>
        {SECTIONS.map((section) => {
          const on = section === active;
          const link = top[section];
          const look = `flex h-13 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold md:h-10 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-[15px] md:font-medium ${
            on ? 'text-accent md:bg-soft md:text-soft-ink' : 'text-muted md:text-ink'
          }`;
          const label = (
            <>
              <Icon path={ICONS[section]} />
              {link.label}
            </>
          );
          return (
            <div key={section} className="contents">
              {wide && subs[section] ? (
                <button
                  type="button"
                  aria-expanded={shown === section}
                  className={look}
                  onClick={() => setUnfolded({ section: shown === section ? null : section, path })}
                >
                  {label}
                  <span
                    aria-hidden="true"
                    className={`ml-auto text-muted ${shown === section ? 'rotate-90' : ''}`}
                  >
                    ›
                  </span>
                </button>
              ) : (
                <Link
                  to={link.to}
                  params={link.params}
                  aria-current={on ? 'page' : undefined}
                  className={look}
                >
                  {label}
                </Link>
              )}
              {shown === section && subs[section] && (
                <div className="hidden flex-col md:flex">
                  {subs[section].map((sub) => {
                    const here = sub.params
                      ? path === sub.to.replace('$handle', sub.params.handle ?? '')
                      : path === sub.to;
                    return (
                      <Link
                        key={sub.to}
                        to={sub.to}
                        params={sub.params}
                        onClick={() => setMenuOpen(false)}
                        aria-current={here ? 'page' : undefined}
                        className={`ml-10 flex h-8.5 items-center border-l-2 px-2 text-sm ${
                          here
                            ? 'border-accent font-semibold text-ink'
                            : 'border-transparent text-muted'
                        }`}
                      >
                        {sub.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
        {!bare && <TrainingGuide />}
      </nav>
      {bare && (
        <div className="fixed inset-x-0 bottom-0 z-30 bg-side pb-[env(safe-area-inset-bottom)] in-data-in-game:hidden">
          <TrainingGuide bar />
        </div>
      )}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col pb-[calc(var(--nav-h)+var(--guide-h,0px))] md:pb-[var(--guide-h,0px)]">
        <WhatsNew />
        {children}
      </div>
    </div>
  );
}
