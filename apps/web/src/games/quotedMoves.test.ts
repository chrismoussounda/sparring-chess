import { describe, expect, it } from 'vitest';
import { quotedMoves } from './quotedMoves.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const sans = (text: string, lang: 'en' | 'fr' = 'en') =>
  quotedMoves(text, [START], lang).flatMap((p) => (typeof p === 'string' ? [] : [p.move.san]));
const joined = (text: string) =>
  quotedMoves(text, [START], 'en')
    .map((p) => (typeof p === 'string' ? p : p.label))
    .join('');

describe('quotedMoves', () => {
  it('follows a line from one move to the next', () => {
    expect(sans('The best line is 1. e4 e5 2. Nf3 Nc6.')).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('starts again from the position for another choice', () => {
    expect(sans('Play Nf3, or maybe d4 instead.')).toEqual(['Nf3', 'd4']);
  });

  it('keeps every word of the text', () => {
    const text = 'Try e4! Then Qxh7# is not legal, e5 is.';
    expect(joined(text)).toBe(text);
  });

  it('leaves squares and illegal moves as words', () => {
    expect(sans('The knight on e4 eyes the d4 square, and Qh5 is far.')).toEqual([]);
  });

  it('reads French piece letters', () => {
    expect(sans('Joue Cf3 puis 1... Cc6', 'fr')).toEqual(['Nf3', 'Nc6']);
  });

  it('does not place a numbered move in a position with another number', () => {
    expect(sans('12. e4 was best.')).toEqual([]);
  });
});
