import type { GuideQuestion } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { guideShapes, isRight, threatUci } from './guide.js';

// After 1.e4 e5 2.Nf3 Qg5: the queen stands free on g5 and eyes g2.
const QG5 = 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('isRight', () => {
  it('wants exactly the answer squares, or none for nothing', () => {
    const free: GuideQuestion = { kind: 'free', answer: ['g5'] };
    expect(isRight(free, { kind: 'squares', squares: ['g5'] })).toBe(true);
    expect(isRight(free, { kind: 'squares', squares: ['g5', 'e5'] })).toBe(false);
    expect(isRight(free, { kind: 'squares', squares: [] })).toBe(false);
    expect(isRight({ kind: 'attacked', answer: [] }, { kind: 'squares', squares: [] })).toBe(true);
  });

  it('checks the king and the threat', () => {
    expect(isRight({ kind: 'king', answer: { safe: false } }, { kind: 'king', safe: false })).toBe(
      true,
    );
    const threat: GuideQuestion = {
      kind: 'threat',
      answer: ['Qxg2'],
      choices: ['Qxg2', 'a6', 'h6'],
    };
    expect(isRight(threat, { kind: 'threat', san: 'Qxg2' })).toBe(true);
    expect(isRight(threat, { kind: 'threat', san: 'a6' })).toBe(false);
  });
});

describe('guideShapes', () => {
  it('shows the picks, then the answer and the wrong picks', () => {
    const question: GuideQuestion = { kind: 'free', answer: ['g5'] };
    expect(guideShapes(QG5, { ply: 4, question, answered: null }, ['e5'])).toEqual([
      expect.objectContaining({ orig: 'e5', brush: 'blue' }),
    ]);
    expect(guideShapes(QG5, { ply: 4, question, answered: false }, ['e5'])).toEqual([
      expect.objectContaining({ orig: 'g5', brush: 'green' }),
      expect.objectContaining({ orig: 'e5', brush: 'red' }),
    ]);
  });

  it("draws the opponent's threat and rings the king", () => {
    expect(threatUci(QG5, 'Qxg2')).toBe('g5g2');
    const threat: GuideQuestion = { kind: 'threat', answer: ['Qxg2'], choices: ['Qxg2', 'a6'] };
    expect(guideShapes(QG5, { ply: 4, question: threat, answered: true }, [])).toEqual([
      expect.objectContaining({ orig: 'g5', dest: 'g2', brush: 'red' }),
    ]);
    const king: GuideQuestion = { kind: 'king', answer: { safe: true } };
    expect(guideShapes(QG5, { ply: 4, question: king, answered: false }, [])).toEqual([
      expect.objectContaining({ orig: 'e1', brush: 'green' }),
    ]);
  });
});
