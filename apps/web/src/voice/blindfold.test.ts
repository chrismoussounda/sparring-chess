import i18next from 'i18next';
import { describe, expect, it } from 'vitest';
import en from '../i18n/locales/en.json';
import fr from '../i18n/locales/fr.json';
import { effectiveBlindfold, positionAnswer, squaresOf, whereAnswer } from './blindfold.js';

const i18n = i18next.createInstance();
await i18n.init({
  resources: { en: { translation: en }, fr: { translation: fr } },
  lng: 'en',
  interpolation: { escapeValue: false },
});
const tEn = i18n.getFixedT('en');
const tFr = i18n.getFixedT('fr');

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// White: Kg1 Qd1 Rf1 Nc3, pawns g2 h2. Black: Kg8 Ra8 Rf8 Bb7, pawns g7 h7. Black to move.
const MIDDLE = 'r4rk1/1b4pp/8/8/8/2N5/6PP/3Q1RK1 b - - 0 20';

describe('squaresOf', () => {
  it('finds one side’s pieces of a kind, file by file', () => {
    expect(squaresOf(START, 'n', 'white')).toEqual(['b1', 'g1']);
    expect(squaresOf(START, 'q', 'black')).toEqual(['d8']);
    expect(squaresOf(MIDDLE, 'r', 'black')).toEqual(['a8', 'f8']);
    expect(squaresOf(MIDDLE, 'b', 'white')).toEqual([]);
  });
});

describe('whereAnswer', () => {
  it('answers for the player, the opponent or a colour', () => {
    expect(whereAnswer(tEn, 'en', MIDDLE, 'q', 'mine', 'white')).toBe('Your queen is on d1.');
    expect(whereAnswer(tEn, 'en', MIDDLE, 'r', 'theirs', 'white')).toBe(
      'Your opponent’s rooks are on a8 and f8.',
    );
    expect(whereAnswer(tEn, 'en', MIDDLE, 'q', 'mine', 'black')).toBe('You have no queens.');
    expect(whereAnswer(tEn, 'en', MIDDLE, 'p', 'black', 'white')).toBe(
      'Black’s pawns are on g7 and h7.',
    );
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'q', 'mine', 'white')).toBe('Ta dame est en d1.');
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'n', 'mine', 'white')).toBe('Ton cavalier est en c3.');
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'r', 'theirs', 'white')).toBe(
      'Les tours adverses sont en a8 et f8.',
    );
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'b', 'mine', 'white')).toBe('Tu n’as pas de fou.');
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'r', 'white', 'black')).toBe(
      'La tour blanche est en f1.',
    );
    expect(whereAnswer(tFr, 'fr', MIDDLE, 'p', 'black', 'white')).toBe(
      'Les pions noirs sont en g7 et h7.',
    );
  });

  it('gives both sides when the question names no side', () => {
    expect(whereAnswer(tEn, 'en', MIDDLE, 'b', 'any', 'black')).toBe(
      'Your bishop is on b7. Your opponent has no bishops.',
    );
    expect(whereAnswer(tFr, 'fr', START, 'k', 'any', 'white')).toBe(
      'Ton roi est en e1. Le roi adverse est en e8.',
    );
    expect(whereAnswer(tEn, 'en', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'q', 'any', 'white')).toBe(
      'There are no queens on the board.',
    );
    expect(whereAnswer(tFr, 'fr', '4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'q', 'any', 'white')).toBe(
      'Il n’y a pas de dame sur l’échiquier.',
    );
  });
});

describe('positionAnswer', () => {
  it('reads every piece and the side to move', () => {
    expect(positionAnswer(tEn, 'en', MIDDLE)).toBe(
      'White: king on g1; queen on d1; rook on f1; knight on c3; pawns on g2 and h2. ' +
        'Black: king on g8; rooks on a8 and f8; bishop on b7; pawns on g7 and h7. Black to move.',
    );
    expect(positionAnswer(tFr, 'fr', START)).toBe(
      'Blancs : roi en e1 ; dame en d1 ; tours en a1 et h1 ; fous en c1 et f1 ; cavaliers en b1 et g1 ; ' +
        'pions en a2, b2, c2, d2, e2, f2, g2 et h2. ' +
        'Noirs : roi en e8 ; dame en d8 ; tours en a8 et h8 ; fous en c8 et f8 ; cavaliers en b8 et g8 ; ' +
        'pions en a7, b7, c7, d7, e7, f7, g7 et h7. Aux blancs de jouer.',
    );
  });
});

describe('effectiveBlindfold', () => {
  it('only hides the pieces when the board cannot be played by voice', () => {
    expect(effectiveBlindfold('board', false)).toBe('pieces');
    expect(effectiveBlindfold('pieces', false)).toBe('pieces');
    expect(effectiveBlindfold('off', true)).toBe('off');
  });
});
