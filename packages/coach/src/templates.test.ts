import { winPercent } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { allowedMoves, buildMoveReport, type MoveContext } from './report.js';
import { templateComment } from './templates.js';

const report = (context: MoveContext) => {
  const result = buildMoveReport(context);
  if (!result) throw new Error('no report');
  return result;
};

const scholar = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

describe('buildMoveReport', () => {
  it('grades the move and keeps the lines in SAN', () => {
    const r = report({
      fen: scholar,
      played: 'd2d3',
      linesBefore: [{ moves: ['h5f7'], score: { mate: 1 } }],
      linesAfter: [{ moves: ['f6h5', 'g2g4'], score: { cp: 900 } }],
    });
    expect(r.color).toBe('white');
    expect(r.classification.class).toBe('missed-win');
    expect(r.bestLine).toEqual(['Qxf7#']);
    expect(r.reply).toEqual(['Nxh5', 'g4']);
    expect(r.scoreAfter).toEqual({ cp: -900 });
    expect(r.bestMotifs).toEqual(expect.arrayContaining(['mateIn1', 'attackingF2F7']));
    expect(allowedMoves(r)).toEqual(['d3', 'Qxf7#', 'Nxh5', 'g4']);
  });

  it('grades a move that ends the game', () => {
    const mate = report({
      fen: scholar,
      played: 'h5f7',
      linesBefore: [{ moves: ['h5f7'], score: { mate: 1 } }],
      linesAfter: [],
    });
    expect(mate.scoreAfter).toEqual({ mate: 1 });
    expect(mate.classification.class).toBe('best');
    const stalemate = report({
      fen: '7k/8/5Q2/8/8/8/8/K7 w - - 0 1',
      played: 'f6f7',
      linesBefore: [{ moves: ['f6g6'], score: { mate: 5 } }],
      linesAfter: [],
    });
    expect(winPercent(stalemate.scoreAfter)).toBe(50);
    expect(stalemate.classification.class).toBe('missed-win');
  });

  it('returns null without engine lines', () => {
    expect(
      buildMoveReport({ fen: scholar, played: 'd2d3', linesBefore: [], linesAfter: [] }),
    ).toBeNull();
  });
});

describe('templateComment', () => {
  it('points out a missed mate in one', () => {
    const r = report({
      fen: scholar,
      played: 'd2d3',
      linesBefore: [{ moves: ['h5f7'], score: { mate: 1 } }],
      linesAfter: [{ moves: ['f6h5'], score: { cp: 900 } }],
    });
    expect(templateComment(r, 'en')).toBe('Qxf7# was checkmate.');
    expect(templateComment(r, 'fr')).toBe('Dxf7# était mat.');
  });

  it('points out a piece left hanging', () => {
    const r = report({
      fen: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1',
      played: 'f3e5',
      linesBefore: [{ moves: ['f3d4'], score: { cp: 300 } }],
      linesAfter: [{ moves: ['d6e5'], score: { cp: 0 } }],
    });
    expect(templateComment(r, 'en')).toBe(
      'Ne5 leaves your knight on e5 without enough protection, and the reply dxe5 wins it. Before each move, check what your opponent can take.',
    );
    expect(templateComment(r, 'fr')).toMatch(
      /^Ce5 laisse ton cavalier en e5 .* la réponse dxe5 le gagne\./,
    );
  });

  it('points out a free piece left on the board', () => {
    const r = report({
      fen: 'k7/8/8/3n4/8/8/8/3RK3 w - - 0 1',
      played: 'e1e2',
      linesBefore: [{ moves: ['d1d5'], score: { cp: 800 } }],
      linesAfter: [{ moves: ['d5b4'], score: { cp: -300 } }],
    });
    expect(templateComment(r, 'en')).toBe(
      'Rxd5 wins the knight on d5, which nothing defends. Always look for free pieces first.',
    );
    expect(templateComment(r, 'fr')).toMatch(/^Txd5 gagne le cavalier en d5/);
  });

  it('warns about a mate the move allows', () => {
    const r = report({
      fen: 'r5k1/5ppp/8/8/7N/8/5PPP/6K1 w - - 0 1',
      played: 'h4f5',
      linesBefore: [{ moves: ['h2h3'], score: { cp: 0 } }],
      linesAfter: [{ moves: ['a8a1'], score: { mate: 1 } }],
    });
    expect(templateComment(r, 'en')).toBe(
      'After Nf5, your opponent has a forced mate in 1: 1... Ra1#.',
    );
  });

  it('says a quiet best move is best, and leaves tactical ones to the coach', () => {
    const quiet = report({
      fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      played: 'g1f3',
      linesBefore: [{ moves: ['g1f3', 'b8c6'], score: { cp: 30 } }],
      linesAfter: [{ moves: ['b8c6'], score: { cp: -30 } }],
    });
    expect(templateComment(quiet, 'en')).toBe('Nf3 is the best move.');
    expect(templateComment(quiet, 'fr')).toBe('Cf3 est le meilleur coup.');

    const fork = report({
      fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1',
      played: 'd5c7',
      linesBefore: [{ moves: ['d5c7', 'e8e7', 'c7a8'], score: { cp: 900 } }],
      linesAfter: [{ moves: ['e8e7', 'c7a8'], score: { cp: -900 } }],
    });
    expect(fork.bestMotifs).toContain('fork');
    expect(templateComment(fork, 'en')).toBeNull();
  });
});
