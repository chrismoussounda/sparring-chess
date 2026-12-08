import { describe, expect, it } from 'vitest';
import { refutation } from './refutation.js';

describe('refutation', () => {
  it('names the queen a free capture wins', () => {
    const fen = 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
    expect(refutation(fen, ['f3g5', 'f8e7', 'g5f3'], false)).toEqual({
      line: ['f3g5'],
      wins: 'q',
    });
  });

  it('stops once the line has won what it wins', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P1Q1/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2';
    const pv = ['c8g4', 'e4d5', 'e7e6', 'h2h3', 'g4f5', 'g2g4', 'f5c2'];
    expect(refutation(fen, pv, false)).toEqual({ line: ['c8g4'], wins: 'q' });
  });

  it('plays a fork through to the capture', () => {
    expect(refutation('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', ['b5c7', 'e8d7', 'c7a8'], false)).toEqual(
      { line: ['b5c7', 'e8d7', 'c7a8'], wins: 'r' },
    );
  });

  it('keeps the recapture and calls an exchange material', () => {
    const fen = 'r3k3/8/1n6/1N6/8/8/8/4K3 w - - 0 1';
    expect(refutation(fen, ['b5c7', 'e8d7', 'c7a8', 'b6a8', 'e1d2'], false)).toEqual({
      line: ['b5c7', 'e8d7', 'c7a8', 'b6a8'],
      wins: 'material',
    });
  });

  it('plays a mate to the end', () => {
    const fen = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq g3 0 2';
    expect(refutation(fen, ['d8h4'], true)).toEqual({ line: ['d8h4'], wins: 'mate' });
  });

  it('shows one move when the line wins nothing', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(refutation(fen, ['e7e5', 'g1f3', 'b8c6'], false)).toEqual({
      line: ['e7e5'],
      wins: null,
    });
  });

  it('gives up on a line that does not fit the position', () => {
    expect(refutation('4k3/8/8/8/8/8/8/4K3 w - - 0 1', ['a2a4'], false)).toBeNull();
  });
});
