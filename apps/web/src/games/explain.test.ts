import type { MoveExplanation } from '@sparring/shared';
import { localSan } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { explanationText, lineText } from './explain.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const text = (e: Partial<MoveExplanation>, ply: number, lng = 'en') => {
  const t = i18n.getFixedT(lng);
  const san = (s: string) => (lng === 'fr' ? localSan(s, 'fr') : s);
  const explanation = { line: [], motif: null, pawns: 0, piece: null, ...e } as MoveExplanation;
  return explanationText(t, san, explanation, ply);
};

describe('lineText', () => {
  it('numbers a line that starts with Black', () => {
    expect(lineText(['Qd4', 'b3', 'Rxa2'], 72, (s) => s)).toBe('36...Qd4 37. b3 Rxa2');
  });
});

describe('explanationText', () => {
  it('says why the first move of the line cannot simply be taken back', () => {
    const e = {
      kind: 'allows' as const,
      line: ['Nxb5', 'Bc5', 'Qxd8', 'Rxd8', 'Nc7'],
      motif: 'deflection',
      takeBack: ['cxb5', 'Qd5+', 'Kh8', 'Qxa8'],
    };
    expect(text(e, 24)).toBe(
      'This allows a deflection (pulling a defender away): 13. Nxb5 Bc5 14. Qxd8 Rxd8 15. Nc7. ' +
        'Taking back with 13...cxb5 fails to 14. Qd5+ Kh8 15. Qxa8.',
    );
    expect(text(e, 24, 'fr')).toContain(
      'Reprendre par 13...cxb5 ne marche pas : 14. Dd5+ Rh8 15. Dxa8.',
    );
  });

  it('names the piece the reply wins', () => {
    const e = { kind: 'loses' as const, line: ['Rxd8', 'Kxd8', 'Nxa4'], pawns: 1 };
    expect(text({ ...e, piece: { type: 'p', square: 'a4' } }, 48)).toBe(
      'This loses the a4 pawn: 25. Rxd8 Kxd8 26. Nxa4.',
    );
    expect(text({ ...e, piece: { type: 'p', square: 'a4' } }, 48, 'fr')).toBe(
      'Ce coup perd le pion a4 : 25. Txd8 Rxd8 26. Cxa4.',
    );
  });

  it('says which idea wins the material', () => {
    const e = { kind: 'loses' as const, line: ['Nc7+', 'Kd8', 'Nxa8'], motif: 'fork', pawns: 5 };
    expect(text({ ...e, piece: { type: 'r', square: 'a8' } }, 20)).toBe(
      'This allows a fork that wins the rook on a8: 11. Nc7+ Kd8 12. Nxa8.',
    );
  });

  it('counts material when no single piece falls', () => {
    expect(text({ kind: 'misses', line: ['Bxf7+', 'Kxf7', 'Ng5+'], pawns: 2 }, 9)).toBe(
      'There was material worth 2 pawns to win: 5. Bxf7+ Kxf7 6. Ng5+.',
    );
    expect(text({ kind: 'misses', line: ['exd5'], pawns: 1 }, 9, 'fr')).toBe(
      'Il y avait un pion à gagner : 5. exd5.',
    );
  });

  it('words mates, ideas and quiet moves', () => {
    expect(text({ kind: 'mateAllowed', line: ['Qxf7#'], pawns: 1 }, 6)).toBe(
      'This allows mate in 1: 4. Qxf7#.',
    );
    expect(text({ kind: 'mateAllowed', line: ['e4+', 'Kg1'], pawns: 8 }, 103)).toBe(
      'This allows mate in 8: 52...e4+ 53. Kg1…',
    );
    expect(text({ kind: 'mateMissed', line: ['Qh7+', 'Kf8', 'Qh8#'], pawns: 2 }, 45, 'fr')).toBe(
      'Il y avait un mat en 2 : 23. Dh7+ Rf8 24. Dh8#.',
    );
    expect(text({ kind: 'missesIdea', line: ['Rc1'], motif: 'pin' }, 31)).toBe(
      'This misses a pin: 16. Rc1.',
    );
    expect(text({ kind: 'eval', line: ['Kh1', 'Rd8'] }, 31)).toBe(
      'No tactic here, but Kh1 kept a better position: 16. Kh1 Rd8.',
    );
  });
});
