import { describe, expect, it } from 'vitest';
import { takeBackLine, takeBackOf } from './takeBack.js';

const CASTLED = 'r1bq1rk1/6pp/n1pb1pn1/pp2p3/4P3/P1N1BNP1/1PP2PBP/R2QR1K1 w - - 2 13';

describe('takeBackOf', () => {
  it('finds the pawn that can take a knight the line leaves on b5', () => {
    const take = takeBackOf(CASTLED, ['Nxb5', 'Bc5', 'Qxd8']);
    expect(take?.san).toBe('cxb5');
    expect(take?.fen.split(' ')[1]).toBe('w');
  });

  it('skips a line that takes back itself', () => {
    expect(takeBackOf(CASTLED, ['Nxb5', 'cxb5'])).toBeNull();
  });

  it('skips a move nothing can take', () => {
    expect(takeBackOf(CASTLED, ['Qe2', 'Bc5'])).toBeNull();
  });

  it('takes with the cheapest piece', () => {
    const fen = '4k3/8/5n2/3p4/4p3/2N5/8/4K3 w - - 0 1';
    expect(takeBackOf(fen, ['Nxe4'])?.san).toBe('dxe4');
  });
});

describe('takeBackLine', () => {
  const take = takeBackOf(CASTLED, ['Nxb5', 'Bc5'])!;

  it('shows the answer that wins the rook after the take-back', () => {
    const lines = [{ moves: ['d1d5', 'g8h8', 'd5a8', 'a6c5'], score: { cp: 362 } }];
    expect(takeBackLine(take, lines, { cp: 163 })).toEqual(['cxb5', 'Qd5+', 'Kh8', 'Qxa8']);
  });

  it('says nothing when taking back is fine', () => {
    const lines = [{ moves: ['d1d5', 'g8h8', 'd5a8'], score: { cp: 40 } }];
    expect(takeBackLine(take, lines, { cp: 20 })).toBeNull();
  });

  it('says nothing about a plain trade in a line that was already good', () => {
    const lines = [{ moves: ['d1d5', 'g8h8', 'd5a8'], score: { cp: 210 } }];
    expect(takeBackLine(take, lines, { cp: 180 })).toBeNull();
  });

  it('counts a mate for the capturer', () => {
    const lines = [{ moves: ['d1d5'], score: { mate: 3 } }];
    expect(takeBackLine(take, lines, { cp: 163 })).toEqual(['cxb5', 'Qd5+']);
  });
});
