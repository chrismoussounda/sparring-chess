import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import type { GuideQuestion } from '@sparring/shared';
import { guideQuestions, pickGuideQuestion } from './guide.js';

const byKind = (list: GuideQuestion[], kind: GuideQuestion['kind']) =>
  list.find((q) => q.kind === kind);

describe('guideQuestions', () => {
  it('finds the attacked piece and the threat against it', () => {
    // 1. e4 d5 2. Qg4?: Bxg4 is the threat; white to move after 2... Nf6 attacks the queen.
    const fen = 'rnbqkb1r/ppp1pppp/5n2/3p4/4P1Q1/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';
    const { real } = guideQuestions(fen, () => 0.3);
    expect(byKind(real, 'attacked')).toEqual({ kind: 'attacked', answer: ['g4'] });
    const threat = byKind(real, 'threat');
    expect(threat?.kind === 'threat' && threat.answer).toEqual(
      expect.arrayContaining(['Bxg4', 'Nxg4']),
    );
  });

  it('finds a free piece to take, and offers "nothing" only when nothing is loose', () => {
    const free = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1';
    expect(byKind(guideQuestions(free).real, 'free')).toEqual({ kind: 'free', answer: ['d5'] });
    const quiet = new Chess().fen();
    expect(byKind(guideQuestions(quiet).control, 'free')).toEqual({ kind: 'free', answer: [] });
    expect(byKind(guideQuestions(quiet).control, 'attacked')).toEqual({
      kind: 'attacked',
      answer: [],
    });
  });

  it('calls the king unsafe before a mate in one, and safe behind its pawns', () => {
    // After 1. f3 e5 2. g4, with White to move again: Qh4# is coming.
    const mate = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR w KQkq - 0 3';
    const flipped = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
    expect(new Chess(flipped).moves()).toContain('Qh4#');
    expect(byKind(guideQuestions(mate).real, 'king')).toEqual({
      kind: 'king',
      answer: { safe: false },
    });
    const castled = 'rnbqkbnr/pppppppp/8/8/8/5NP1/PPPPPPBP/RNBQ1RK1 w kq - 0 4';
    expect(byKind(guideQuestions(castled).control, 'king')).toEqual({
      kind: 'king',
      answer: { safe: true },
    });
  });

  it('gives the threat question 3 or 4 unique choices with the answers among them', () => {
    const fen = 'rnbqkb1r/ppp1pppp/5n2/3p4/4P1Q1/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3';
    const threat = byKind(guideQuestions(fen).real, 'threat');
    if (threat?.kind !== 'threat') throw new Error('no threat question');
    expect(new Set(threat.choices).size).toBe(threat.choices.length);
    expect(threat.choices.length).toBeGreaterThanOrEqual(3);
    expect(threat.choices).toEqual(expect.arrayContaining(threat.answer));
  });
});

describe('pickGuideQuestion', () => {
  it('leaves out the kinds the player has down', () => {
    const fen = '4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1';
    expect(pickGuideQuestion(fen, [], () => 0.5)?.kind).toBe('free');
    expect(pickGuideQuestion(fen, ['free'], () => 0.5)?.kind).not.toBe('free');
  });
});
