import type { Weakness } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import {
  fixedText,
  focusIdeaText,
  isWeaknessKind,
  trendText,
  weaknessCounts,
  weaknessGloss,
  weaknessTitle,
} from './weakness.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const tEn = i18n.getFixedT('en');
const tFr = i18n.getFixedT('fr');

const clearance: Weakness = {
  kind: 'idea',
  key: 'clearance',
  count: 114,
  missed: 70,
  allowed: 51,
  fixed: 0,
  cost: 8.1,
  trend: { recent: 6.61, before: 3.45, games: { recent: 10, before: 1 } },
};

describe('weakness text', () => {
  it('counts an idea as missed and allowed, and its fixed positions', () => {
    expect(weaknessCounts(tEn, clearance)).toBe('Missed 70 · allowed 51');
    expect(fixedText(tEn, clearance)).toBe('0 of 114 positions fixed');
    expect(fixedText(tFr, clearance)).toBe('Positions corrigées : 0 sur 114');
  });

  it('gives the trend with the games of each span', () => {
    expect(trendText(tEn, clearance, 'en')).toBe(
      'Last 30 days: 6.6% lost per game (10 games) · before: 3.5% (1 game)',
    );
    expect(trendText(tFr, clearance, 'fr')).toBe(
      '30 derniers jours : 6,6 % perdus par partie (10 parties) · avant : 3,5 % (1 partie)',
    );
  });

  it('says when neither span has such a mistake', () => {
    const clean = {
      ...clearance,
      trend: { recent: 0, before: 0, games: { recent: 10, before: 5 } },
    };
    expect(trendText(tEn, clean, 'en')).toBe(
      'None in your last 15 games (60 days): the cost comes from older games',
    );
    expect(trendText(tFr, clean, 'fr')).toBe(
      'Aucune dans tes 15 dernières parties (60 jours) : le coût vient de parties plus anciennes',
    );
  });

  it('says when there are too few games for a trend', () => {
    expect(trendText(tEn, { ...clearance, trend: null }, 'en')).toBe(
      'Too few recent games for a trend (it needs 5 in each 30-day span)',
    );
  });

  it('explains ideas and families, not endgames or openings', () => {
    expect(weaknessGloss(tEn, 'idea', 'clearance')).toMatch(/^a clearance/);
    expect(weaknessGloss(tEn, 'family', 'fork|middlegame')).toBe('a fork');
    expect(weaknessGloss(tEn, 'endgame', 'rookEndgame')).toBeNull();
    expect(weaknessGloss(tEn, 'opening', 'black|Scotch Game')).toBeNull();
  });

  it('titles each kind', () => {
    expect(weaknessTitle(tEn, 'opening', 'black|Scotch Game')).toBe('Scotch Game');
    expect(weaknessTitle(tFr, 'time-trouble', '')).toBe('Zeitnot');
    expect(isWeaknessKind('idea')).toBe(true);
    expect(isWeaknessKind('missed')).toBe(false);
  });

  it('says why a puzzle is in an idea training set', () => {
    const focus = { kind: 'idea' as const, key: 'clearance' };
    const puzzle = (motifs: string[], allowed: string[]) => ({ motifs, allowed });
    expect(focusIdeaText(tEn, focus, puzzle(['clearance'], []))).toBe(
      'This move missed a clearance (moving a piece out of the way to open a line).',
    );
    expect(focusIdeaText(tEn, focus, puzzle(['fork'], ['clearance']))).toMatch(
      /^This move allowed a clearance .+ for your opponent\.$/,
    );
    expect(focusIdeaText(tFr, focus, puzzle(['clearance'], ['clearance']))).toMatch(
      /^Ce coup a laissé passer un dégagement .+, et ton adversaire aurait pu utiliser la même idée\.$/,
    );
    expect(focusIdeaText(tEn, focus, puzzle(['fork'], []))).toBeNull();
    expect(
      focusIdeaText(tEn, { kind: 'endgame', key: 'clearance' }, puzzle(['clearance'], [])),
    ).toBeNull();
    expect(focusIdeaText(tEn, null, puzzle(['clearance'], []))).toBeNull();
  });
});
