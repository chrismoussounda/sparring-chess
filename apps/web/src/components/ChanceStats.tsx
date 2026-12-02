import type { ChanceCount, ChanceThemeStats } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';
import { button } from './ui.js';

export function ChanceStats({ themes, canEdit }: { themes: ChanceThemeStats[]; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  if (themes.length === 0 && !canEdit) return null;
  const missed = themes.some((theme) => theme.taken < theme.answered);
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent' });
  const count = ({ taken, answered }: ChanceCount) => `${taken}/${answered}`;
  const span = (theme: ChanceThemeStats) =>
    theme.before.answered === 0
      ? t('chanceStats.allRecent')
      : theme.recent.answered === 0
        ? t('chanceStats.noneRecent', { before: count(theme.before) })
        : t('chanceStats.recent', { recent: count(theme.recent), before: count(theme.before) });

  return (
    <section
      aria-labelledby="chance-stats-title"
      className="flex flex-col gap-2 rounded-md border border-stone-300 p-3 dark:border-stone-700"
    >
      <h2 id="chance-stats-title" className="font-semibold">
        {t('chanceStats.title')}
      </h2>
      {themes.length === 0 ? (
        <p className="text-sm text-stone-500">{t('chanceStats.empty')}</p>
      ) : (
        <>
          <p className="text-sm text-stone-500">{t('chanceStats.intro')}</p>
          <ul className="flex flex-col gap-3">
            {themes.map((theme) => {
              const rate = theme.taken / theme.answered;
              return (
                <li key={theme.theme} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{motifName(t, theme.theme)}</span>
                    <span className="tabular-nums">
                      {count(theme)} · {percent.format(rate)}
                    </span>
                  </div>
                  <div
                    role="meter"
                    aria-label={motifName(t, theme.theme)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(rate * 100)}
                    className="h-1.5 overflow-hidden rounded-full bg-stone-200 dark:bg-stone-800"
                  >
                    <div className="h-full bg-amber-500" style={{ width: `${rate * 100}%` }} />
                  </div>
                  <p className="text-xs text-stone-500">{span(theme)}</p>
                </li>
              );
            })}
          </ul>
          {canEdit && missed && (
            <>
              <p className="text-sm text-stone-500">{t('chanceStats.puzzles')}</p>
              <Link to="/puzzles" className={`${button} text-center`}>
                {t('chanceStats.openPuzzles')}
              </Link>
            </>
          )}
        </>
      )}
    </section>
  );
}
