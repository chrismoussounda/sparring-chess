import { getPrefs, subscribePrefs } from './prefs.js';

export const APP_THEMES = ['system', 'light', 'dark'] as const;

export type AppTheme = (typeof APP_THEMES)[number];

const THEME_COLORS = { light: '#f6f1e7', dark: '#0e1113' } as const;

export function appTheme(name: string): AppTheme {
  return (APP_THEMES as readonly string[]).includes(name) ? (name as AppTheme) : 'system';
}

export function resolveScheme(theme: AppTheme, systemDark: boolean): 'light' | 'dark' {
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

/** Keeps the `dark` class and the browser bar colour in step with the setting. */
export function startAppearance() {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const scheme = resolveScheme(appTheme(getPrefs().appTheme), media.matches);
    document.documentElement.classList.toggle('dark', scheme === 'dark');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[scheme]);
  };
  apply();
  media.addEventListener('change', apply);
  subscribePrefs(apply);
}
