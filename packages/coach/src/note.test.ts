import { describe, expect, it } from 'vitest';
import { noteOf } from './note.js';
import { buildMoveReport, type MoveContext } from './report.js';

const noteFor = (context: MoveContext) => {
  const report = buildMoveReport(context);
  if (!report) throw new Error('no report');
  return { report, note: noteOf(report) };
};

const line = (moves: string, cp: number) => ({ moves: moves.split(' '), score: { cp } });

// A real rapid game, Black to move, with its stored depth-18 lines.
const h4 = {
  fen: '8/8/2p3p1/P3Pk1p/1P3P2/1bN1K3/6PP/8 b - - 0 33',
  played: 'h5h4',
  linesBefore: [
    line('b3c4 g2g3 g6g5 f4g5 f5e5 h2h4 c4e6 a5a6 e6c8 a6a7 c8b7 c3a4', -634),
    line('g6g5 f4g5 b3e6 g5g6 f5g6 e3f4 c6c5 b4c5 e6c8 c5c6 g6f7 c3d5', -656),
    line('c6c5 b4b5 g6g5 f4g5 b3e6 a5a6 e6c8 c3e4 c8e6 b5b6 f5e5 e4c5', -672),
  ],
  linesAfter: [
    line('a5a6 g6g5 f4g5 h4h3 g2g4 f5g4 a6a7 g4g5 a7a8q g5g6 a8c6 g6g7', 825),
    line('g2g4 h4g3 h2g3 b3c4 c3e4 c4e6 e4c5 g6g5 a5a6 g5f4 g3f4 e6c4', 683),
  ],
};

const bb5 = {
  fen: '8/8/2N1P3/P5k1/1P1K4/6Pp/7P/5b2 b - - 0 40',
  played: 'f1b5',
  linesBefore: [
    line('g5f6 d4d5 f1a6 d5d6 a6c8 c6d4 f6g6 e6e7 g6f7 b4b5 c8b7 d6d7', -863),
    line('g5g6 d4c5 g6f5 e6e7 f5e4 e7e8q e4f3 e8e5 f3g2 g3g4 g2g1 c5d6', -923),
  ],
  linesAfter: [
    line('d4d5 g5h6 c6d4 b5a6 d5d6 h6g6 b4b5 a6b7 a5a6 b7e4 e6e7 g6h5', 1109),
    line('d4c5 g5f6 c5b5 f6e6 a5a6 e6f5 a6a7 f5e4 a7a8q e4e3 a8a2 e3f3', 973),
  ],
};

// White is a queen up for a rook; Qa5 stops guarding b2.
const won = '4k3/8/8/8/8/1r6/1P6/Q3K3 w - - 0 1';

describe('noteOf', () => {
  it('notes 33...h4, which made a lost position worse', () => {
    const { report, note } = noteFor(h4);
    expect(report.classification.class).toBe('good');
    // The pawn the reply line takes on g5 is won back on the next move, so only the eval counts.
    expect(note).toEqual({ position: 'lost', cause: 'eval', motif: null, pawns: 1.9 });
  });

  it('notes 40...Bb5 by its eval drop', () => {
    const { report, note } = noteFor(bb5);
    expect(report.classification.class).toBe('good');
    expect(note).toEqual({ position: 'lost', cause: 'eval', motif: null, pawns: 2.5 });
  });

  it('notes material allowed in a won position', () => {
    const { report, note } = noteFor({
      fen: won,
      played: 'a1a5',
      linesBefore: [line('a1a8 e8e7 a8b7', 600)],
      linesAfter: [line('b3b2 a5a6', -500)],
    });
    expect(report.classification.class).toBe('good');
    expect(note).toEqual({ position: 'won', cause: 'allowed', motif: null, pawns: 1 });
  });

  it('notes material the best move would have won', () => {
    const { note } = noteFor({
      fen: won,
      played: 'e1d2',
      linesBefore: [line('a1a8 e8e7 a8b7 e7d6 b7b3', 650)],
      linesAfter: [line('e8e7 a1a7 e7d6 a7a6 d6c5', -600)],
    });
    expect(note).toEqual({ position: 'won', cause: 'missed', motif: 'exposedKing', pawns: 5 });
  });

  it('skips material the engine sees coming back', () => {
    const { note } = noteFor({
      fen: won,
      played: 'a1a5',
      linesBefore: [line('a1a8 e8e7 a8b7', 600)],
      linesAfter: [line('b3b2 a5a6', -570)],
    });
    expect(note).toBeNull();
  });

  it('leaves the best move, real errors and open positions alone', () => {
    expect(noteFor({ ...h4, played: 'b3c4', linesAfter: [line('g2g3', 634)] }).note).toBeNull();
    const blunder = noteFor({
      fen: won,
      played: 'a1a5',
      linesBefore: [line('a1a8 e8e7 a8b7', 600)],
      linesAfter: [line('b3b2 a5a6', 200)],
    });
    expect(blunder.report.classification.class).toBe('missed-win');
    expect(blunder.note).toBeNull();
    const even = noteFor({
      fen: won,
      played: 'a1a5',
      linesBefore: [line('a1a8 e8e7 a8b7', 50)],
      linesAfter: [line('b3b2 a5a6', 250)],
    });
    expect(even.note).toBeNull();
  });

  it('notes a short mate let go, but not a long one', () => {
    const mate = (n: number) => ({ moves: ['a1a8', 'e8e7', 'a8b7'], score: { mate: n } });
    const after = [line('b3b2 a5a6', -900)];
    expect(
      noteFor({ fen: won, played: 'a1a5', linesBefore: [mate(3)], linesAfter: after }).note,
    ).toEqual({
      position: 'won',
      cause: 'mate',
      motif: null,
      pawns: 0,
    });
    expect(
      noteFor({ fen: won, played: 'a1a5', linesBefore: [mate(10)], linesAfter: after }).note,
    ).toBeNull();
  });

  it('ignores eval drops past ten pawns and mate scores', () => {
    expect(
      noteFor({ ...bb5, linesBefore: [line(bb5.linesBefore[0]!.moves.join(' '), -1100)] }).note,
    ).toBeNull();
    expect(
      noteFor({
        ...bb5,
        linesAfter: [{ moves: bb5.linesAfter[0]!.moves, score: { mate: 12 } }],
      }).note,
    ).toBeNull();
  });
});
