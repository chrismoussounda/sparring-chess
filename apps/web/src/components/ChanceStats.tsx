import type { ChanceCount, ChanceThemeStats } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { motifName } from '../i18n/motifs.js';
import { button, card, heading } from './ui.js';

export function ChanceStats({ themes, canEdit }: { themes: ChanceThemeStats[]; canEdit: boolean }) {
  const { t, i18n } = useTranslation();
  if (themes.length === 0 && !canEdit) return null;
  const missed = themes.some((theme) => theme.taken < theme.answered);
  const allRecent = themes.every((theme) => theme.before.answered === 0);
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent' });
  const count = ({ taken, answered }: ChanceCount) => `${taken}/${answered}`;
  const span = (theme: ChanceThemeStats) =>
    theme.before.answered === 0
      ? t('chanceStats.allRecent')
      : theme.recent.answered === 0
        ? t('chanceStats.noneRecent', { before: count(theme.before) })
        : t('chanceStats.recent', { recent: count(theme.recent), before: count(theme.before) });

  return (
    <section aria-labelledby="chance-stats-title" className={card}>
      <h2 id="chance-stats-title" className={heading}>
        {t('chanceStats.title')}
      </h2>
      {themes.length === 0 ? (
        <p className="text-sm text-muted">{t('chanceStats.empty')}</p>
      ) : (
        <>
          <p className="text-sm text-muted">{t('chanceStats.intro')}</p>
          {allRecent && <p className="text-xs text-muted">{t('chanceStats.allRecent')}</p>}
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
                    className="h-1.5 overflow-hidden rounded-full bg-line"
                  >
                    <div
                      className="h-full rounded-full bg-warn-ink"
                      style={{ width: `${rate * 100}%` }}
                    />
                  </div>
                  {!allRecent && <p className="text-xs text-muted">{span(theme)}</p>}
                </li>
              );
            })}
          </ul>
          {canEdit && missed && (
            <>
              <p className="text-sm text-muted">{t('chanceStats.puzzles')}</p>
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
