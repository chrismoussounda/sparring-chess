import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Maia1, lc0MoveReader, maia1Level, parseMoveStat, parseNodeValue } from './maia1.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const CASTLES = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';

describe('maia1Level', () => {
  it('rounds to the nearest trained level', () => {
    expect(maia1Level(800)).toBe(1100);
    expect(maia1Level(1349)).toBe(1300);
    expect(maia1Level(1350)).toBe(1400);
    expect(maia1Level(2400)).toBe(1900);
  });
});

describe('lc0 output', () => {
  it('reads a move and its policy', () => {
    const line =
      'info string e7e5  (322 ) N:       0 (+ 0) (P: 42.30%) (WL:  -.-----) (D: -.---) (M:  -.-) (Q: -0.04624) (U: 0.73813) (S:  0.69190) (V:  -.----) ';
    expect(parseMoveStat(line)).toEqual({ move: 'e7e5', p: 0.423 });
    expect(parseMoveStat('info string b7b8q (1801) N: 0 (+ 0) (P:  1.05%)')).toEqual({
      move: 'b7b8q',
      p: 0.0105,
    });
  });

  it('reads the value of the root and skips it as a move', () => {
    const line =
      'info string node  (  20) N:       1 (+ 0) (P:  0.00%) (WL: -0.04391) (D: 0.038) (M:  0.0) (Q: -0.04391) (V: -0.0462) ';
    expect(parseMoveStat(line)).toBeNull();
    expect(parseNodeValue(line)).toBe(-0.04391);
  });

  it('turns king-takes-rook castling into standard UCI', () => {
    const white = lc0MoveReader({ fen: CASTLES });
    expect(white('e1h1')).toBe('e1g1');
    expect(white('e1a1')).toBe('e1c1');
    expect(white('a1a8')).toBe('a1a8');
    const black = lc0MoveReader({ fen: CASTLES, moves: ['a1b1'] });
    expect(black('e8h8')).toBe('e8g8');
    expect(black('e8a8')).toBe('e8c8');
  });

  it('keeps a rook move from e1 to h1 as it is', () => {
    expect(lc0MoveReader({ fen: '4k3/8/8/8/8/8/8/4R1K1 w - - 0 1' })('e1h1')).toBeNull();
    expect(lc0MoveReader({ fen: '4k3/8/8/8/8/8/6K1/4R3 w - - 0 1' })('e1h1')).toBe('e1h1');
  });
});

const dir = fileURLToPath(new URL('../../../.engines/', import.meta.url));
const lc0 = process.env.LC0_PATH ?? ['lc0/lc0.exe', 'lc0/lc0'].map((p) => dir + p).find(existsSync);

describe.skipIf(!lc0)('Maia-1 through lc0', () => {
  let maia: Maia1;

  beforeAll(async () => {
    maia = await Maia1.create({ path: lc0!, weightsDir: dir + 'maia' });
  });
  afterAll(() => maia.close());

  it('gives the human move distribution', async () => {
    const policy = await maia.policy({ fen: START, moves: ['e2e4'] }, 1100);
    const total = Object.values(policy.moves).reduce((sum, p) => sum + p, 0);
    expect(Object.keys(policy.moves)).toHaveLength(20);
    expect(total).toBeCloseTo(1, 5);
    expect(policy.moves.e7e5).toBeGreaterThan(0.3);
    expect(policy.score).toBeGreaterThan(0.3);
    expect(policy.score).toBeLessThan(0.7);
  });

  it('switches levels between calls and reads castling', async () => {
    const low = await maia.policy({ fen: CASTLES }, 1100);
    const high = await maia.policy({ fen: CASTLES }, 1900);
    expect(low.moves.e1g1).toBeGreaterThan(0);
    expect(low.moves.e1h1).toBeUndefined();
    expect(low.moves).not.toEqual(high.moves);
  });
});
