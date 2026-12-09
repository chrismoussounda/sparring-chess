import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { badgeName } from './badgeName.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});

describe('badgeName', () => {
  it('names every kind of badge in both languages', () => {
    const names = (lng: string) =>
      ['first-mate', 'clean-game', 'win:800', 'puzzle:1000', 'skill:pieces', 'odd'].map((key) =>
        badgeName(i18n.getFixedT(lng), key),
      );
    expect(names('en')).toEqual([
      'First checkmate',
      'Blunder-free game',
      'Beat level 800',
      'Puzzles 1000',
      en.placement.units.pieces,
      'odd',
    ]);
    expect(names('fr')).toEqual([
      'Premier mat',
      'Partie sans gaffe',
      'Victoire au niveau 800',
      'Exercices 1000',
      fr.placement.units.pieces,
      'odd',
    ]);
  });
});
