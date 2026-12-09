import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { factsComment } from './fallback.js';
import { buildMoveReport } from './report.js';

const report = (best: number) =>
  buildMoveReport({
    fen: START_FEN,
    played: 'g1h3',
    linesBefore: [{ moves: ['e2e4', 'e7e5', 'g1f3'], score: { cp: best } }],
    linesAfter: [{ moves: ['e7e5', 'd2d4'], score: { cp: 500 } }],
  })!;

describe('factsComment', () => {
  it('says what the better line keeps in words, not as an evaluation', () => {
    expect(factsComment(report(150), 'en')).toBe(
      'Nh3 is a blunder. Better was 1. e4 e5 2. Nf3, which keeps the upper hand.',
    );
    expect(factsComment(report(150), 'fr')).toBe(
      'Ch3 est une gaffe. Il fallait jouer 1. e4 e5 2. Cf3, qui garde l’avantage.',
    );
    expect(factsComment(report(400), 'en')).toMatch(/which keeps a winning position\.$/);
    expect(factsComment(report(20), 'en')).toMatch(/which keeps the balance\.$/);
    expect(factsComment(report(-200), 'fr')).toMatch(/qui résiste le mieux\.$/);
  });
});
