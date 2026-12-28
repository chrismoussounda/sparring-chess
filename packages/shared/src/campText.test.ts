import { describe, expect, it } from 'vitest';
import { STRUCTURE_TEXTS } from './camp.js';
import { briefLines, judgedText, planNames, replyText } from './campText.js';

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

describe('planNames', () => {
  const { owner, other } = STRUCTURE_TEXTS['closed-centre'].en;
  const move = (san: string, from: string) => ({ san, from, to: /[a-h][1-8]/.exec(san)![0] });

  it('finds a move of the side the plan is for', () => {
    expect(planNames(other, 'black', move('h6', 'h7'))).toBe(true);
    expect(planNames(other, 'black', move('Re8', 'f8'))).toBe(true);
    expect(planNames(other, 'black', move('a6', 'a7'))).toBe(false);
    expect(planNames(other, 'white', move('h6', 'h5'))).toBe(false);
    expect(planNames(owner, 'white', move('Re1', 'f1'))).toBe(true);
  });

  it('finds a piece whose squares are named in words', () => {
    expect(planNames(other, 'black', move('Ne7', 'c6'))).toBe(true);
    expect(planNames(other, 'black', move('Ng6', 'e7'))).toBe(true);
    expect(planNames(owner, 'white', move('Nf1', 'd2'))).toBe(true);
    expect(planNames(owner, 'white', move('g3', 'g2'))).toBe(false);
    expect(planNames(STRUCTURE_TEXTS.london.en.owner, 'white', move('Ne5', 'f3'))).toBe(true);
  });

  it('takes a bare square after a preposition for a place, not a pawn move', () => {
    const plan = 'Put a rook on b1, then b4–b5.';
    expect(planNames(plan, 'white', move('b1', 'b2'))).toBe(false);
    expect(planNames(plan, 'white', move('b5', 'b4'))).toBe(true);
  });

  it('keeps to the piece the plan moves, along its route', () => {
    expect(planNames('Play Nbd2–f1–g3.', 'white', move('Ng3', 'f1'))).toBe(true);
    expect(planNames('Play Nbd2–f1–g3.', 'white', move('Nd2', 'b1'))).toBe(true);
    expect(planNames('Play Nbd2–f1–g3.', 'white', move('Nd2', 'f3'))).toBe(false);
  });

  it('tells a capture from a push', () => {
    const plan = 'Meet it with ...cxb5.';
    expect(planNames(plan, 'black', { san: 'cxb5+', from: 'c6', to: 'b5' })).toBe(true);
    expect(planNames(plan, 'black', move('b5', 'b7'))).toBe(false);
  });
});
