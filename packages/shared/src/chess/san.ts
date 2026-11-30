import type { Language } from '../i18n.js';

const FRENCH_PIECES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };
const ENGLISH_PIECES = Object.fromEntries(
  Object.entries(FRENCH_PIECES).map(([en, fr]) => [fr, en]),
);

/** SAN in the player's language: French uses R, D, T, F and C for the pieces. */
export function localSan(san: string, lang: Language): string {
  if (lang === 'en') return san;
  return san.replace(/[KQRBN]/g, (letter) => FRENCH_PIECES[letter]!);
}

export function englishSan(san: string, lang: Language): string {
  if (lang === 'en') return san;
  return san.replace(/[RDTFC](?=[a-h1-8x])|(?<==)[DTFC]/g, (letter) => ENGLISH_PIECES[letter]!);
}
