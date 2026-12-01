import { describe, expect, it } from 'vitest';
import { moveIdea } from './moveIdea.js';

describe('moveIdea', () => {
  it('names a mate, a check with what it attacks and a capture', () => {
    const scholar = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
    expect(moveIdea(scholar, 'h5f7')).toEqual({ kind: 'mate' });
    expect(moveIdea('4k3/1r6/8/8/4N3/8/8/4K3 w - - 0 1', 'e4d6')).toEqual({
      kind: 'check',
      attacks: [{ type: 'r', square: 'b7' }],
    });
    expect(moveIdea('4k3/8/4p3/3P4/8/8/8/4K3 w - - 0 1', 'd5e6')).toEqual({
      kind: 'takes',
      piece: { type: 'p', square: 'e6' },
    });
  });

  it('names a new threat on an undefended piece', () => {
    expect(moveIdea('4k3/8/8/2n5/8/8/8/R3K3 w - - 0 1', 'a1a5')).toEqual({
      kind: 'threatens',
      attacks: [{ type: 'n', square: 'c5' }],
    });
  });

  it('names a piece taken out of danger or protected', () => {
    expect(moveIdea('4k3/8/8/8/8/8/r7/R3K3 w - - 0 1', 'a1b1')).toMatchObject({
      kind: 'saves',
      piece: { type: 'r', square: 'a1' },
      moved: true,
    });
    expect(moveIdea('1r2k3/8/8/8/8/2K5/8/1N6 w - - 0 1', 'c3c2')).toMatchObject({
      kind: 'saves',
      moved: false,
    });
  });

  it('says nothing about a quiet move', () => {
    expect(moveIdea('4k3/8/8/8/8/8/8/4K3 w - - 0 1', 'e1d1')).toBeNull();
  });
});
