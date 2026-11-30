import { describe, expect, it } from 'vitest';
import { isDefended, isHanging, isInBadSpot, isTrapped, materialDiff } from './attacks.js';
import { Board, between, parseSquare as sq, ray, squareName } from './board.js';

const names = (squares: number[]) => squares.map(squareName).sort();

describe('Board', () => {
  it('round-trips a FEN', () => {
    const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    expect(Board.fromFen(fen).fen()).toBe(fen);
  });

  it('computes attacks with blockers', () => {
    const board = Board.fromFen('4k3/8/8/3p4/8/1B6/8/4K3 w - - 0 1');
    expect(names(board.attacks(sq('b3')))).toEqual(['a2', 'a4', 'c2', 'c4', 'd1', 'd5']);
    expect(names(board.attackers('w', sq('d5')))).toEqual(['b3']);
  });

  it('gives lines between and through squares', () => {
    expect(names(between(sq('a1'), sq('d4')))).toEqual(['b2', 'c3']);
    expect(between(sq('a1'), sq('b3'))).toEqual([]);
    expect(ray(sq('c3'), sq('d4'))).toHaveLength(8);
  });

  it('finds pins to the king', () => {
    const board = Board.fromFen('4k3/4r3/8/8/4B3/8/8/4K3 w - - 0 1');
    expect(board.pin('w', sq('e4'))).not.toBeNull();
    expect(board.pin('w', sq('e4'))).toContain(sq('e7'));
    expect(board.pin('b', sq('e7'))).toBeNull();
    const blocked = Board.fromFen('4k3/4r3/8/4p3/4B3/8/8/4K3 w - - 0 1');
    expect(blocked.pin('w', sq('e4'))).toBeNull();
  });

  it('plays moves through chess.js', () => {
    const board = Board.fromFen('4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1').play({
      from: sq('e2'),
      to: sq('e4'),
    });
    expect(board.turn).toBe('b');
    expect(board.epSquare).toBe(sq('e3'));
  });
});

describe('attack helpers', () => {
  it('sees a defence through an enemy slider', () => {
    const board = Board.fromFen('6k1/3q1pbp/2b1p1p1/1BPp4/rp1PnP2/4PRNP/4Q1P1/4B1K1 w - - 0 1');
    const knight = board.pieceAt(sq('e4'))!;
    expect(isDefended(board, knight, sq('e4'))).toBe(true);
  });

  it('flags hanging pieces and pieces attacked by cheaper ones', () => {
    const board = Board.fromFen('4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1');
    const knight = board.pieceAt(sq('e5'))!;
    expect(isHanging(board, knight, sq('e5'))).toBe(true);
    expect(isInBadSpot(board, sq('e5'))).toBe(true);
    expect(materialDiff(board, 'w')).toBe(2);
  });

  it('knows a trapped piece', () => {
    expect(isTrapped(Board.fromFen('r3k3/B1p5/1p6/8/8/8/8/4K3 w - - 0 1'), sq('a7'))).toBe(true);
    expect(isTrapped(Board.fromFen('r3k3/B7/1p6/8/8/8/8/4K3 w - - 0 1'), sq('a7'))).toBe(false);
  });
});

describe('isTrapped (lichess-puzzler cases)', () => {
  it.each([
    ['q3k3/7p/8/4N2q/3PP3/4B3/8/4K2R b - - 0 1', false],
    ['q3k3/7p/8/4N2q/3PP3/4B3/7R/4K2R b - - 0 1', true],
    ['q3k3/7p/8/4N2b/3PP3/4B3/7R/4K2R b - - 0 1', false],
    ['4k3/7p/8/4N2q/3PP2p/4B3/8/4K3 b - - 0 1', false],
    // chess.js needs both kings; the original has none for Black.
    ['k7/3P4/8/4N2b/7p/6N1/8/4K3 b - - 0 1', true],
  ])('%s → %s', (fen, trapped) => {
    expect(isTrapped(Board.fromFen(fen), sq('h5'))).toBe(trapped);
  });
});
