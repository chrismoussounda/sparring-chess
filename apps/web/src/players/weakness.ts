import {
  TREND_DAYS,
  TREND_MIN_GAMES,
  WEAKNESS_KINDS,
  type Weakness,
  type WeaknessKind,
} from '@sparring/shared';
import type { TFunction } from 'i18next';
import { motifName } from '../i18n/motifs.js';

export const isWeaknessKind = (value: unknown): value is WeaknessKind =>
  (WEAKNESS_KINDS as readonly unknown[]).includes(value);

export function weaknessTitle(t: TFunction, kind: WeaknessKind, key: string): string {
  switch (kind) {
    case 'idea':
    case 'endgame':
      return motifName(t, key);
    case 'family': {
      const [motif = '', phase = 'middlegame'] = key.split('|');
      return t('profile.family', { motif: motifName(t, motif), phase: t(`phases.${phase}`) });
    }
    case 'opening':
      return key.split('|').slice(1).join('|');
    case 'time-trouble':
      return t('profile.timeTrouble');
  }
}

export function weaknessGloss(t: TFunction, kind: WeaknessKind, key: string): string | null {
  const motif = kind === 'idea' ? key : kind === 'family' ? key.split('|')[0] : undefined;
  if (!motif) return null;
  const gloss = t(`ideas.${motif}`, { defaultValue: '' });
  return gloss || null;
}

export function weaknessCounts(t: TFunction, weakness: Weakness): string {
  const { kind, key, count } = weakness;
  switch (kind) {
    case 'idea':
      return t('profile.missedAllowed', {
        missed: weakness.missed ?? 0,
        allowed: weakness.allowed ?? 0,
      });
    case 'endgame':
      return t('profile.endgameDetail', { count });
    case 'family':
      return t('profile.familyDetail', { count });
    case 'opening':
      return t('profile.openingDetail', {
        color: t(`colors.${key.split('|')[0] ?? 'white'}`),
        count,
      });
    case 'time-trouble':
      return t('profile.timeTroubleDetail', { count });
  }
}

export const fixedText = (t: TFunction, weakness: Weakness) =>
  t('profile.fixed', { fixed: weakness.fixed, count: weakness.count });

export function trendText(t: TFunction, weakness: Weakness, language: string): string {
  const { trend } = weakness;
  if (!trend) return t('profile.noTrend', { days: TREND_DAYS, count: TREND_MIN_GAMES });
  const format = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
  const recent = t('profile.trendRecent', {
    days: TREND_DAYS,
    value: format.format(trend.recent),
    count: trend.games.recent,
  });
  const before = t('profile.trendBefore', {
    value: format.format(trend.before),
    count: trend.games.before,
  });
  return `${recent} · ${before}`;
}
