import { describe, expect, it } from 'vitest';
import { briefLines, judgedText, replyText } from './campText.js';

describe('judgedText', () => {
  it('backs a sound move the engine does not prefer', () => {
    expect(
      judgedText('en', { san: 'Nc3', verdict: 'logical', principles: ['develops'], best: 'Nf3' }),
    ).toBe('Nc3 brings a piece into play. The engine prefers Nf3, but your move makes sense.');
  });

  it('says nothing of a balance when the move wins or the position is won', () => {
    const move = { verdict: 'logical', principles: [], best: 'Qxf2#' } as const;
    expect(judgedText('en', { ...move, san: 'Qxf2#' })).toBe('Qxf2# is checkmate.');
    expect(judgedText('fr', { ...move, san: 'Qxf2#' })).toBe('Dxf2# : échec et mat.');
    expect(judgedText('en', { ...move, san: 'Nd6', best: null })).toBe('Nd6 holds the position.');
  });

  it('names the broken principle of a loose move, in French', () => {
    expect(
      judgedText('fr', { san: 'Qh5', verdict: 'loose', principles: ['early-queen'], best: 'Nf3' }),
    ).toBe(
      'Dh5 tient l’équilibre ici, mais il sort la dame tôt, où elle peut être chassée : à éviter en général.',
    );
  });

  it('gives the better move after a mistake', () => {
    expect(
      judgedText('en', {
        san: 'g4',
        verdict: 'mistake',
        principles: ['weakens-king'],
        best: 'Re1',
      }),
    ).toBe('g4 is a mistake: it pushes a pawn in front of the castled king. The move was Re1.');
  });

  it('says which piece a weak move leaves en prise', () => {
    expect(
      judgedText('fr', {
        san: 'Bc4',
        verdict: 'inaccurate',
        principles: ['develops'],
        best: 'Nc3',
        exposed: [{ piece: 'p', square: 'e4' }],
      }),
    ).toBe(
      'Fc4 met une pièce en jeu, mais laisse filer une partie de l’avantage : Cc3 était plus précis. Il laisse ton pion e4 en prise.',
    );
  });
});

describe('replyText', () => {
  it('says what the reply does and attacks', () => {
    expect(
      replyText('en', {
        san: 'c5',
        principles: ['pawn-break'],
        attacks: [{ piece: 'p', square: 'd4' }],
        structure: null,
      }),
    ).toBe(
      'Your opponent plays c5: it challenges the enemy pawns (a pawn break). It attacks your pawn d4.',
    );
  });
});

describe('briefLines', () => {
  it('describes the position without naming a move', () => {
    expect(
      briefLines('en', {
        structure: { id: 'advance-chain', mine: false },
        undeveloped: [{ piece: 'n', square: 'b8' }],
        kingInCentre: true,
        breaks: ['c5', 'f6'],
        hanging: [],
      }),
    ).toEqual([
      expect.stringMatching(/^Advanced pawn chain\. Strike the base/),
      'Still at home: knight b8.',
      'Your king is still in the centre: think about castling.',
      'Pawn breaks you could play: c5 and f6.',
    ]);
  });
});
