import { describe, expect, it } from 'vitest';
import { isLanguage, pickLanguage } from './i18n.js';

describe('pickLanguage', () => {
  it('picks the first supported base language', () => {
    expect(pickLanguage(['de-DE', 'fr-CA', 'en-US'])).toBe('fr');
  });

  it('falls back to English', () => {
    expect(pickLanguage(['de', 'es'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });
});

describe('isLanguage', () => {
  it('accepts only supported codes', () => {
    expect(isLanguage('fr')).toBe(true);
    expect(isLanguage('FR')).toBe(false);
    expect(isLanguage(42)).toBe(false);
  });
});
