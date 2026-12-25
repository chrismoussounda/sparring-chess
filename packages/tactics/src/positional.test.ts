import { describe, expect, it } from 'vitest';
import { movePrinciples, positionalFacts, structureOf } from './positional.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('structureOf', () => {
  it.each([
    ['iqp', 'w', 'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 10'],
    ['hanging-pawns', 'w', 'r2q1rk1/p3bppp/bp2pn2/8/2PP4/5N2/P3BPPP/R1BQ1RK1 w - - 0 12'],
    ['carlsbad', 'w', 'rnbqkb1r/ppp2ppp/5n2/3p4/3P4/2N5/PP2PPPP/R1BQKBNR w KQkq - 0 5'],
    ['advance-chain', 'w', 'rn1qkbnr/pp3ppp/2p1p3/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R w KQkq - 0 5'],
    ['closed-centre', 'w', 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R w KQkq - 0 6'],
    ['slav', 'b', 'rnbqkb1r/pp2pppp/2p2n2/3p4/2PP4/5N2/PP2PPPP/RNBQKB1R w KQkq - 2 4'],
    ['qgd', 'b', 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR w KQkq - 2 4'],
    ['london', 'w', 'rnbqkb1r/pp3ppp/4pn2/2pp4/3P1B2/2P1PN2/PP3PPP/RN1QKB1R b KQkq - 0 5'],
    ['big-centre', 'w', 'rnbqkb1r/ppp1pp1p/3p1np1/8/3PPP2/2N5/PPP3PP/R1BQKBNR b KQkq - 0 4'],
  ])('finds %s', (id, owner, fen) => {
    expect(structureOf(fen)).toEqual({ id, owner });
  });

  it('no longer calls the centre closed once ...d5 strikes', () => {
    expect(
      structureOf('r1bq1rk1/ppp2ppp/2n2n2/2bpp3/2B1P3/P2P1N2/1PP2PPP/RNBQ1RK1 w - - 0 7'),
    ).toBeNull();
  });

  it('finds nothing at the start', () => {
    expect(structureOf(START)).toBeNull();
  });
});

describe('positionalFacts', () => {
  it('describes development, centre and pawn weaknesses', () => {
    const facts = positionalFacts(
      'r1bq1rk1/pp2bppp/2n1pn2/8/3P4/2NB1N2/PP3PPP/R1BQ1RK1 w - - 0 10',
    );
    expect(facts.sides.w.undeveloped).toEqual(['c1']);
    expect(facts.sides.w.castled).toBe(true);
    expect(facts.sides.w.isolated).toEqual(['d4']);
    expect(facts.sides.w.passed).toEqual([]);
    expect(facts.sides.b.halfOpenFiles).toEqual(['d']);
    expect(facts.openFiles).toEqual(['c']);
    expect(facts.sides.w.centrePawns).toEqual(['d4']);
  });

  it('lists the pawn breaks of the side to move', () => {
    const facts = positionalFacts(
      'rn1qkbnr/pp3ppp/2p1p3/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R b KQkq - 1 5',
    );
    expect(facts.sides.b.breaks).toEqual(expect.arrayContaining(['c5', 'f6']));
    expect(facts.sides.w.breaks).toEqual([]);
  });

  it('counts doubled pawns and knights on the rim', () => {
    const facts = positionalFacts('4k3/8/8/8/8/2P5/N1P5/4K3 w - - 0 1');
    expect(facts.sides.w.doubled).toEqual(['c']);
    expect(facts.sides.w.knightsOnRim).toEqual(['a2']);
  });
});

describe('movePrinciples', () => {
  it('praises a central pawn and a developing move', () => {
    expect(movePrinciples(START, 'e2e4')).toEqual(['centre-pawn', 'contests-centre']);
    expect(movePrinciples(START, 'g1f3')).toEqual(['develops', 'contests-centre']);
  });

  it('flags an early queen and a piece moved twice', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    expect(movePrinciples(fen, 'd1h5')).toContain('early-queen');
    const later = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2';
    expect(movePrinciples(later, 'b8c6', ['e2e4', 'e7e5', 'g1f3'])).not.toContain(
      'same-piece-twice',
    );
    const knightBack = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(movePrinciples(knightBack, 'f3g5', ['e2e4', 'e7e5', 'g1f3', 'g8f6'])).toContain(
      'same-piece-twice',
    );
  });

  it('notices castling, a pawn break and a weakened king', () => {
    const italian = 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R w KQkq - 0 6';
    expect(movePrinciples(italian, 'e1g1')).toContain('castles');
    const caro = 'rn1qkbnr/pp3ppp/2p1p3/3pPb2/3P4/5N2/PPP2PPP/RNBQKB1R b KQkq - 1 5';
    expect(movePrinciples(caro, 'c6c5')).toContain('pawn-break');
    const castled = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7';
    expect(movePrinciples(castled, 'g2g4')).toContain('weakens-king');
  });

  it('keeps opening rules to the opening and king rules to real king walks', () => {
    const developed = 'r2qk2r/ppp1bppp/2np1n2/4p3/2B1P1b1/2NPBN2/PPP2PPP/R2QK2R w KQkq - 0 7';
    expect(movePrinciples(developed, 'h2h3')).not.toContain('flank-pawn');
    const castled = 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 7';
    expect(movePrinciples(castled, 'g1h1')).not.toContain('king-walk');
    const centre = 'r1bqk2r/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQK2R w KQkq - 0 6';
    expect(movePrinciples(centre, 'e1e2')).toContain('king-walk');
  });

  it('accepts a retreat from an attack, a pawn that hits a piece, a fianchetto and a recapture', () => {
    const ruy = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];
    const beforeA6 = 'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    expect(movePrinciples(beforeA6, 'a7a6', ruy)).not.toContain('flank-pawn');
    expect(movePrinciples(beforeA6, 'h7h6', ruy)).toContain('flank-pawn');
    const afterA6 = 'r1bqkbnr/1ppp1ppp/p1n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 4';
    expect(movePrinciples(afterA6, 'b5a4', [...ruy, 'a7a6'])).not.toContain('same-piece-twice');
    const indian = 'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq - 0 2';
    expect(movePrinciples(indian, 'g7g6', ['d2d4', 'g8f6', 'c2c4'])).not.toContain('flank-pawn');
    const scandinavian = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2';
    expect(movePrinciples(scandinavian, 'd8d5', ['e2e4', 'd7d5', 'e4d5'])).not.toContain(
      'early-queen',
    );
  });

  it('counts a piece that came back home as developed', () => {
    const fen = 'rnbqkb1r/pppppppp/5n2/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 3 2';
    expect(positionalFacts(fen).sides.w.undeveloped).toContain('g1');
    expect(positionalFacts(fen, ['g1f3', 'g8f6', 'f3g1']).sides.w.undeveloped).not.toContain('g1');
  });

  it('returns nothing for an illegal move', () => {
    expect(movePrinciples(START, 'e2e5')).toEqual([]);
  });
});
