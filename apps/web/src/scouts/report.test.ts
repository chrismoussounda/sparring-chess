import { localSan, type ScoutReportItem } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { scoutItemText } from './report.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const text = (lang: 'en' | 'fr', item: ScoutReportItem) =>
  scoutItemText(i18n.getFixedT(lang), item, 'Eurickjr', (san) => localSan(san, lang), lang);

const items: ScoutReportItem[] = [
  { kind: 'first-move', san: 'e4', games: 120, share: 1, score: 0.52 },
  { kind: 'reply', against: 'e4', san: 'e5', opening: 'Italian Game', games: 90, share: 0.8 },
  { kind: 'reply', against: 'd4', san: 'Nf6', opening: null, games: 20, share: 0.55 },
  { kind: 'weak-opening', color: 'black', opening: 'Sicilian Defense', games: 12, score: 0.25 },
  { kind: 'strong-opening', color: 'white', opening: 'Italian Game', games: 40, score: 0.7 },
  { kind: 'loses-in', phase: 'middlegame', losses: 30, share: 0.6 },
  { kind: 'blunders', perGame: 1.84, games: 50 },
  { kind: 'clock', phaseShare: { opening: 0.2, middlegame: 0.6, endgame: 0.2 }, games: 280 },
  { kind: 'time-trouble', share: 0.31, games: 280 },
  { kind: 'timeouts', count: 9, share: 0.18 },
  { kind: 'captures', bias: 0.4 },
  { kind: 'captures', bias: -0.3 },
  { kind: 'queens-off', share: 0.47, games: 300 },
  { kind: 'trades', bias: 0.75 },
  { kind: 'trades', bias: -0.25 },
  { kind: 'castling', side: 'queenside', share: 0.3, games: 300 },
  { kind: 'castling', side: 'none', share: 0.35, games: 300 },
  { kind: 'record', wins: 1, draws: 0, losses: 2 },
];

describe('scoutItemText', () => {
  it('words every fact in both languages without a missing value', () => {
    for (const lang of ['en', 'fr'] as const) {
      for (const item of items) {
        const line = text(lang, item);
        expect(line).not.toMatch(/{{|scout\.|undefined|NaN/);
        expect(line).toMatch(/[.!]$/);
      }
    }
  });

  it('writes moves with numbers in the player’s notation and shares as percents', () => {
    expect(text('en', items[1]!)).toBe(
      'Against 1.e4, Eurickjr answers 1…e5 in 80% of games (mostly: Italian Game).',
    );
    expect(text('fr', items[2]!)).toBe('Contre 1.d4, Eurickjr répond 1…Cf6 dans 55 % des parties.');
  });

  it('rounds blunders per game in the language’s decimals', () => {
    expect(text('en', items[6]!)).toContain('makes 1.8 blunders per game');
    expect(text('fr', items[6]!)).toContain('1,8 gaffe par partie');
    expect(text('en', items[6]!)).toContain('in the 50 games with an engine analysis');
  });

  it('says which way a style leans', () => {
    expect(text('en', items[10]!)).toContain('more than');
    expect(text('en', items[11]!)).toContain('less than');
    expect(text('fr', items[14]!)).toBe('Eurickjr évite les échanges de pièces.');
  });
});
