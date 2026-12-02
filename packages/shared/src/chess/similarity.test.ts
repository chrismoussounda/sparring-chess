import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { positionDistance } from './similarity.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const after = (...moves: string[]) => {
  const chess = new Chess();
  moves.forEach((m) => chess.move(m));
  return { fen: chess.fen(), ply: moves.length };
};

describe('positionDistance', () => {
  it('is 0 for the same position, whatever the move order', () => {
    const a = after('e4', 'e5', 'Nf3', 'Nc6');
    const b = after('Nf3', 'Nc6', 'e4', 'e5');
    expect(positionDistance(a, a)).toBe(0);
    expect(positionDistance(a, b)).toBe(0);
  });

  it('counts a pawn move as two squares and a piece move as half', () => {
    const start = { fen: START, ply: 0 };
    expect(positionDistance(start, after('e4'))).toBe(2);
    expect(positionDistance(start, after('Nf3'))).toBe(0.5);
  });

  it('weighs missing material by its value', () => {
    const full = { fen: START, ply: 20 };
    const noQueen = { fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1', ply: 20 };
    expect(positionDistance(full, noQueen)).toBe(9.5);
  });

  it('adds the share of motifs that differ', () => {
    const base = { fen: START, ply: 0 };
    expect(positionDistance({ ...base, motifs: ['fork'] }, { ...base, motifs: ['fork'] })).toBe(0);
    expect(positionDistance({ ...base, motifs: ['fork'] }, { ...base, motifs: ['pin'] })).toBe(2);
    expect(
      positionDistance({ ...base, motifs: ['fork', 'pin'] }, { ...base, motifs: ['fork'] }),
    ).toBe(1);
  });

  it('adds a step when the phase differs', () => {
    const endgame = '4k3/pppppppp/8/8/8/8/PPPPPPPP/4K3 w - - 0 40';
    expect(positionDistance({ fen: endgame, ply: 10 }, { fen: endgame, ply: 80 })).toBe(0);
    expect(positionDistance({ fen: START, ply: 0 }, { fen: START, ply: 40 })).toBe(3);
  });
});
