import type { MoveExplanation, MoveView } from '@sparring/shared';
import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { chanceAt, chanceText } from './chances.js';

const move = (
  ply: number,
  classification: MoveView['classification'],
  winBefore: number,
  winAfter: number,
) => ({ ply, classification, winBefore, winAfter, note: null, explanation: null }) as MoveView;

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});

describe('chanceAt', () => {
  // 2...Bc5? left e5 hanging, 3. Nc3?! did not take it.
  const moves = [
    move(3, 'best', 60, 60),
    move(4, 'mistake', 45, 34),
    move(5, 'inaccuracy', 66, 56),
  ];

  it('finds an error the reply let go', () => {
    expect(chanceAt(moves, 4)).toMatchObject({ reply: { ply: 5 }, outcome: 'missed' });
  });

  it('tells a clean punishment from a reply that kept most of it with an error', () => {
    const kept = [moves[1]!, move(5, 'inaccuracy', 66, 61)];
    expect(chanceAt(kept, 4)?.outcome).toBe('partly');
    expect(chanceAt([moves[1]!, move(5, 'good', 66, 64)], 4)?.outcome).toBe('punished');
  });

  it('ignores good moves, inaccuracies and the last move', () => {
    expect(chanceAt(moves, 3)).toBeNull();
    expect(chanceAt([move(4, 'inaccuracy', 45, 38), moves[2]!], 4)).toBeNull();
    expect(chanceAt(moves, 5)).toBeNull();
  });

  it('ignores careless moves in decided games', () => {
    const noted = { ...moves[1]!, note: {} } as MoveView;
    expect(chanceAt([noted, moves[2]!], 4)).toBeNull();
  });
});

describe('chanceText', () => {
  const loses = {
    kind: 'loses',
    line: ['Nxe5', 'Nc6', 'Nxc6'],
    motif: null,
    pawns: 1,
    piece: { type: 'p', square: 'e5' },
  } as MoveExplanation;

  it('says what the opponent left to take', () => {
    expect(chanceText(i18n.getFixedT('en'), '2...Bc5?', loses)).toBe(
      "Your opponent's 2...Bc5? left the e5 pawn to take, and you let it go.",
    );
    expect(chanceText(i18n.getFixedT('fr'), '2...Fc5?', loses)).toBe(
      'Avec 2...Fc5?, ton adversaire laissait le pion e5 à prendre, mais tu n’en as pas profité.',
    );
  });

  it('names a mate or falls back to a plain chance', () => {
    const mate = { ...loses, kind: 'mateAllowed', piece: null, pawns: 3 } as MoveExplanation;
    expect(chanceText(i18n.getFixedT('en'), '20. Qf3??', mate)).toBe(
      "Your opponent's 20. Qf3?? allowed mate in 3, and you let it go.",
    );
    expect(chanceText(i18n.getFixedT('en'), '10. Bg5?', null)).toBe(
      "Your opponent's 10. Bg5? gave you a chance, and you let it go.",
    );
  });
});
