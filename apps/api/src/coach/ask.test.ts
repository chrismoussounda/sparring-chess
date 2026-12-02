import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { namedMoves } from './ask.js';

const SHILLING = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'.split(' ');

const fenAfter = (sans: readonly string[]) => {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
};

describe('namedMoves', () => {
  it('finds a move legal in the current position, typed without the capture sign', () => {
    const line = SHILLING.slice(0, 8);
    const moves = namedMoves(fenAfter(line), 'What about Nf7?', 'en', line);
    expect(moves.map((m) => [m.san, m.instead])).toEqual([['Nxf7', undefined]]);
  });

  it('looks earlier in the line for a move asked in place of another', () => {
    const moves = namedMoves(
      fenAfter(SHILLING),
      'what if he plays bf7 instead of nf7, on 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5 Qg5 5.Nxf7',
      'en',
      SHILLING,
    );
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ san: 'Bxf7+', instead: 'Nxf7' });
    expect(moves[0]!.before).toBe(fenAfter(SHILLING.slice(0, 8)));
  });

  it('reads French piece letters', () => {
    const moves = namedMoves(fenAfter(SHILLING), 'Et si Ff7 au lieu de Cf7 ?', 'fr', SHILLING);
    expect(moves.map((m) => m.san)).toEqual(['Bxf7+']);
  });

  it('does not read a move played in the line as an alternative to another', () => {
    const line = ['e4', 'e5', 'Nf3'];
    expect(namedMoves(fenAfter(line), 'Why did I play Nf3?', 'en', line)).toEqual([]);
  });

  it('stays fast on a long line and a long question', () => {
    const chess = new Chess();
    const line: string[] = [];
    for (let i = 0; i < 300; i++) {
      const moves = chess.moves();
      if (moves.length === 0) break;
      line.push(chess.move(moves[(i * 7) % moves.length]!).san);
    }
    const started = performance.now();
    namedMoves(chess.fen(), 'zz '.repeat(160), 'en', line);
    expect(performance.now() - started).toBeLessThan(1000);
  });

  it('ignores earlier positions when the line does not lead to the position', () => {
    expect(namedMoves(fenAfter(SHILLING), 'What about Bf7?', 'en', ['d4'])).toEqual([]);
  });
});
