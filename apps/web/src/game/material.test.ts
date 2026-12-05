import { describe, expect, it } from 'vitest';
import { materialDiff } from './material.js';

describe('materialDiff', () => {
  it('is level at the start', () => {
    const start = materialDiff('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(start.white).toEqual({ extra: [], lead: 0 });
    expect(start.black).toEqual({ extra: [], lead: 0 });
  });

  it('shows the extra pieces of each side and the lead of the side ahead', () => {
    // White has won a knight; Black has a pawn more.
    const fen = 'r1bqkbnr/ppppp1pp/8/8/8/8/PPPPP2P/RNBQKBNR w KQkq - 0 1';
    expect(materialDiff(fen)).toEqual({
      white: { extra: ['n'], lead: 2 },
      black: { extra: ['p'], lead: 0 },
    });
  });

  it('counts a promoted queen against the pawns', () => {
    const fen = '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1';
    expect(materialDiff(fen).white).toEqual({ extra: ['q'], lead: 9 });
  });
});
