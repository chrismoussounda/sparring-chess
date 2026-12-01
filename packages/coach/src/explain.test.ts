import { describe, expect, it } from 'vitest';
import { explainMove } from './explain.js';
import { buildMoveReport, type MoveContext } from './report.js';

const explain = (context: MoveContext) => {
  const report = buildMoveReport(context);
  if (!report) throw new Error('no report');
  return explainMove(report);
};

const line = (moves: string, score: { cp: number } | { mate: number }) => ({
  moves: moves.split(' '),
  score,
});

// Real rapid games with their stored depth-18 lines.
const qe3 = {
  fen: '5k2/3q2pp/5p2/2p1pP2/1pP1P3/1Q5P/PP1r2P1/4R1K1 w - - 7 36',
  played: 'b3e3',
  linesBefore: [
    line('g1h1 f8e8 b3e3 d7d4 e3b3 d4d7', { cp: 0 }),
    line('g1h2 d2d3 b3c2 h7h6 a2a4 d3d2 c2b3 d7d4', { cp: -17 }),
  ],
  linesAfter: [
    line('d7d4 b2b3 d2a2 g1h2 a2d2 e3g3 d2d3 g3h4 h7h6 e1b1', { cp: 185 }),
    line('d7d6 a2a3 d6d4 a3b4 c5b4 b2b3 d2d3 e3d4', { cp: 49 }),
  ],
};

const rd8 = {
  fen: 'r7/4k2p/2pR2p1/4Pb2/p7/2N5/PPP2PPP/6K1 b - - 1 24',
  played: 'a8d8',
  linesBefore: [
    line('a4a3 b2a3 f5d7 c3e4 a8a5 f2f4 d7f5 e4f6 a5c5 f6h7', { cp: -338 }),
    line('a8a5 f2f4 g6g5 f4g5 a5e5 d6c6 a4a3 b2b4', { cp: -385 }),
  ],
  linesAfter: [
    line('d6d8 e7d8 c3a4 d8c7 c2c4 f5b1 a2a3 b1a2 b2b4', { cp: 598 }),
    line('g2g4 f5d7 c3a4 d8b8 f2f3 b8b4', { cp: 483 }),
  ],
};

describe('explainMove', () => {
  it('names the pawn the reply wins', () => {
    expect(explain(qe3)).toEqual({
      kind: 'loses',
      line: ['Qd4', 'b3', 'Rxa2'],
      motif: null,
      pawns: 1,
      piece: { type: 'p', square: 'a2' },
    });
  });

  it('does not blame a pawn the best line gives up too', () => {
    const result = explain(rd8);
    expect(result?.kind).not.toBe('loses');
    expect(result?.kind).not.toBe('misses');
  });

  it('names a piece left hanging when the line ends at once', () => {
    expect(
      explain({
        fen: '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1',
        played: 'f3e5',
        linesBefore: [line('f3d4', { cp: 300 })],
        linesAfter: [line('d6e5', { cp: 0 })],
      }),
    ).toMatchObject({
      kind: 'loses',
      line: ['dxe5'],
      pawns: 3,
      piece: { type: 'n', square: 'e5' },
    });
  });

  it('names a free piece the best move takes', () => {
    expect(
      explain({
        fen: 'k7/8/8/3n4/8/8/8/3RK3 w - - 0 1',
        played: 'e1e2',
        linesBefore: [line('d1d5 a8b7', { cp: 800 })],
        linesAfter: [line('d5b4 d1d4', { cp: -300 })],
      }),
    ).toMatchObject({
      kind: 'misses',
      line: ['Rxd5', 'Kb7'],
      pawns: 3,
      piece: { type: 'n', square: 'd5' },
    });
  });

  it('does not call a plain trade a hanging piece', () => {
    const result = explain({
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R b KQkq - 0 5',
      played: 'c6d4',
      linesBefore: [
        line('f8b4 d4c6 b7c6 f1d3 e8g8 e1g1 d7d5 e4d5 c6d5 d1f3', { cp: -16 }),
        line('f6e4 c3e4 d8e7 f1d3 c6d4 e1g1 d7d5 e4g5 d4e6 f1e1', { cp: -30 }),
      ],
      linesAfter: [line('d1d4 d7d6 c1f4 f8e7 f2f3 c8e6 e1c1 e8g8 c1b1 f6d7', { cp: 110 })],
    });
    expect(result?.motif).not.toBe('hangingPiece');
  });

  it('gives a missed mate and an allowed mate with their lines', () => {
    const scholar = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    expect(
      explain({
        fen: scholar,
        played: 'd2d3',
        linesBefore: [line('h5f7', { mate: 1 })],
        linesAfter: [line('f6h5', { cp: 900 })],
      }),
    ).toMatchObject({ kind: 'mateMissed', line: ['Qxf7#'], pawns: 1 });
    expect(
      explain({
        fen: 'r5k1/5ppp/8/8/7N/8/5PPP/6K1 w - - 0 1',
        played: 'h4f5',
        linesBefore: [line('h2h3', { cp: 0 })],
        linesAfter: [line('a8a1', { mate: 1 })],
      }),
    ).toMatchObject({ kind: 'mateAllowed', line: ['Ra1#'], pawns: 1 });
  });

  it('falls back to the best line, and says nothing about the best move', () => {
    const quiet = {
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      linesBefore: [line('e2e4 e7e5 g1f3', { cp: 30 })],
      linesAfter: [line('e7e5 g1f3', { cp: 60 })],
    };
    expect(explain({ ...quiet, played: 'g2g4' })).toMatchObject({
      kind: 'eval',
      line: ['e4', 'e5', 'Nf3'],
    });
    expect(explain({ ...quiet, played: 'e2e4' })).toBeNull();
  });
});
