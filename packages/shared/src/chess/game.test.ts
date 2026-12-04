import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  gameStatus,
  hasMatingMaterial,
  isValidFen,
  isPromotionMove,
  legalDests,
  parseUci,
  sameMove,
  replay,
  resultOf,
  START_FEN,
} from './index.js';

describe('replay', () => {
  it('replays UCI moves and returns SAN', () => {
    const { chess, moves } = replay(START_FEN, ['e2e4', 'e7e5', 'g1f3']);
    expect(moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(chess.turn()).toBe('b');
  });

  it('throws on an illegal move', () => {
    expect(() => replay(START_FEN, ['e2e5'])).toThrow();
  });
});

describe('parseUci', () => {
  it('reads promotions', () => {
    expect(parseUci('e7e8q')).toEqual({ from: 'e7', to: 'e8', promotion: 'q' });
    expect(parseUci('e2e4').promotion).toBeUndefined();
  });
});

describe('legalDests', () => {
  it('lists the 20 opening moves from 10 squares', () => {
    const dests = legalDests(new Chess());
    expect(dests.size).toBe(10);
    expect([...dests.values()].flat()).toHaveLength(20);
    expect(dests.get('g1')?.sort()).toEqual(['f3', 'h3']);
  });

  it('lists a promotion square once', () => {
    const dests = legalDests(new Chess('8/4P3/8/8/8/8/k7/4K3 w - - 0 1'));
    expect(dests.get('e7')).toEqual(['e8']);
  });
});

describe('isPromotionMove', () => {
  const chess = new Chess('8/4P3/8/8/8/8/k7/4K3 w - - 0 1');
  it('detects pawn promotions only', () => {
    expect(isPromotionMove(chess, 'e7', 'e8')).toBe(true);
    expect(isPromotionMove(chess, 'e1', 'e2')).toBe(false);
  });
});

describe('sameMove', () => {
  it('matches a tap on any promotion and a spoken piece only when it is the expected one', () => {
    expect(sameMove('e7e8q', 'e7', 'e8')).toBe(true);
    expect(sameMove('e7e8q', 'e7', 'e8', 'q')).toBe(true);
    expect(sameMove('e7e8q', 'e7', 'e8', 'n')).toBe(false);
    expect(sameMove('e2e4', 'e2', 'e4')).toBe(true);
    expect(sameMove('e2e4', 'e2', 'e3')).toBe(false);
  });
});

describe('gameStatus', () => {
  it('detects checkmate and the winner', () => {
    const { chess } = replay(START_FEN, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
    const status = gameStatus(chess);
    expect(status).toEqual({ kind: 'checkmate', winner: 'black' });
    expect(resultOf(status)).toBe('0-1');
  });

  it('detects stalemate', () => {
    expect(gameStatus(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({
      kind: 'draw',
      reason: 'stalemate',
    });
  });

  it('detects insufficient material', () => {
    expect(gameStatus(new Chess('8/8/8/8/8/8/k7/4K3 w - - 0 1'))).toMatchObject({
      reason: 'insufficient-material',
    });
  });

  it('detects threefold repetition', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    const { chess } = replay(START_FEN, [...shuffle, ...shuffle]);
    expect(gameStatus(chess)).toMatchObject({ reason: 'threefold' });
  });

  it('is playing at the start', () => {
    expect(resultOf(gameStatus(new Chess()))).toBe('*');
  });
});

describe('hasMatingMaterial', () => {
  const material = (fen: string, side: 'white' | 'black') =>
    hasMatingMaterial(new Chess(fen), side);

  it('counts pawns, rooks, queens and two minor pieces', () => {
    expect(material('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'white')).toBe(true);
    expect(material('4k3/8/8/8/8/8/8/2B1KN2 w - - 0 1', 'white')).toBe(true);
  });

  it('needs blocking material for a lone minor piece', () => {
    expect(material('4k3/8/8/8/8/8/8/4KN2 w - - 0 1', 'white')).toBe(false);
    expect(material('4k3/4p3/8/8/8/8/8/4KN2 w - - 0 1', 'white')).toBe(true);
    expect(material('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'white')).toBe(false);
  });

  it('cannot mate with bishops that all stand on one colour', () => {
    expect(material('4k3/8/8/8/8/8/8/2B1KB2 w - - 0 1', 'white')).toBe(true);
    expect(material('4k3/8/8/8/8/8/8/3BKB2 w - - 0 1', 'white')).toBe(false);
    expect(material('2b1k3/8/8/8/8/8/8/4KB2 w - - 0 1', 'white')).toBe(false);
    expect(material('3bk3/8/8/8/8/8/8/4KB2 w - - 0 1', 'white')).toBe(true);
    expect(material('4kn2/8/8/8/8/8/8/3BKB2 w - - 0 1', 'white')).toBe(true);
  });
});

describe('isValidFen', () => {
  it('rejects malformed positions', () => {
    expect(isValidFen(START_FEN)).toBe(true);
    expect(isValidFen('8/8/8/8/8/8/8/8 w - - 0 1')).toBe(false);
  });

  it('rejects positions where the side that just moved is in check', () => {
    expect(isValidFen('k7/8/8/8/8/8/8/R3K3 w - - 0 1')).toBe(false);
    expect(isValidFen('8/8/8/8/8/8/2kK4/8 w - - 0 1')).toBe(false);
    expect(isValidFen('k7/8/8/8/8/8/8/R3K3 b - - 0 1')).toBe(true);
  });
});
