import { Link, useRouterState } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from './Logo.js';
import { TrainingGuide } from '../training/TrainingGuide.js';
import { useDevice } from '../players/device.js';
import { isBoardRoute, sectionOf, type Section } from './nav.js';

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
  const device = useDevice();
  const username = device?.username;
  const active = sectionOf(path);
  const rail = isBoardRoute(path);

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
      <nav
        aria-label={t('nav.label')}
        className={`fixed inset-x-0 bottom-0 z-40 grid in-data-in-game:max-md:hidden grid-cols-5 border-t border-line bg-side px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 md:sticky md:top-0 md:flex md:h-dvh md:flex-none md:flex-col md:overflow-y-auto md:gap-1 md:border-t-0 md:border-r md:pt-5 ${
          rail
            ? 'md:w-19 md:items-center md:px-2 xl:w-58 xl:items-stretch xl:px-3.5'
            : 'md:w-58 md:px-3.5'
        }`}
      >
        <Link
          to="/"
          className={`hidden items-center gap-2.5 pb-4 text-2xl font-semibold text-ink md:flex ${rail ? 'xl:px-3' : 'px-3'}`}
        >
          <Logo />
          <span className={rail ? 'sr-only xl:not-sr-only' : undefined}>Sparring</span>
        </Link>
        {SECTIONS.map((section) => {
          const on = section === active;
          const link = top[section];
          return (
            <div key={section} className="contents">
              <Link
                to={link.to}
                params={link.params}
                aria-current={on ? 'page' : undefined}
                className={`flex h-13 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold ${
                  on ? 'text-accent md:bg-soft md:text-soft-ink' : 'text-muted md:text-ink'
                } ${rail ? 'md:h-14 md:w-15 xl:h-10 xl:w-auto xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[15px] xl:font-medium' : 'md:h-10 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-[15px] md:font-medium'}`}
              >
                <Icon path={ICONS[section]} />
                {link.label}
              </Link>
              {on && subs[section] && (
                <div className={`hidden flex-col ${rail ? 'xl:flex' : 'md:flex'}`}>
                  {subs[section].map((sub) => {
                    const here = sub.params
                      ? path === sub.to.replace('$handle', sub.params.handle ?? '')
                      : path === sub.to;
                    return (
                      <Link
                        key={sub.to}
                        to={sub.to}
                        params={sub.params}
                        aria-current={here ? 'page' : undefined}
                        className={`ml-11 flex h-8.5 items-center border-l-2 px-2.5 text-sm ${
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
        <TrainingGuide rail={rail} />
      </nav>
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col pb-[calc(var(--nav-h)+var(--guide-h,0px))] md:pb-0">
        {children}
      </div>
    </div>
  );
}
