import type { RatingSeries } from '@sparring/shared';
import type { TFunction } from 'i18next';

export const formatNumber = (lang: string, value: number, digits: number) =>
  value.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });

export function seriesLabel(t: TFunction, lang: string, series: RatingSeries) {
  const text = t('progress.series', {
    timeClass: t(`timeClasses.${series.timeClass}`),
    site: t(`sources.${series.source}`),
  });
  return text.charAt(0).toLocaleUpperCase(lang) + text.slice(1);
}

export function changeText(t: TFunction, change: number | null) {
  if (change === null) return t('progress.noChange');
  const sign = change > 0 ? '+' : change < 0 ? '−' : '±';
  return t('progress.change', { change: `${sign}${Math.abs(change)}` });
}

export const OUTCOME_COLORS = {
  win: 'var(--viz-win)',
  draw: 'var(--viz-draw)',
  loss: 'var(--viz-loss)',
} as const;

export const seriesKey = (s: RatingSeries) => `${s.source}|${s.timeClass}`;
