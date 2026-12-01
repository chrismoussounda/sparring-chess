import { describe, expect, it } from 'vitest';
import { materialSignature, pawnBitboards, pawnFiles, phaseOf } from './structure.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LUCENA = '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1';

describe('structure', () => {
  it('maps pawns to bitboards', () => {
    expect(pawnBitboards(START)).toEqual({ white: 0xff00n, black: 0xff000000000000n });
    expect(pawnBitboards(LUCENA)).toEqual({ white: 1n << 49n, black: 0n });
  });

  it('writes material strongest first', () => {
    expect(materialSignature(START)).toBe('QRRBBNNPPPPPPPP-QRRBBNNPPPPPPPP');
    expect(materialSignature(LUCENA)).toBe('RP-R');
  });

  it('lists the files that hold pawns', () => {
    expect(pawnFiles(START)).toBe('abcdefgh/abcdefgh');
    expect(pawnFiles(LUCENA)).toBe('b/-');
  });

  it('splits the game into phases', () => {
    expect(phaseOf(START, 1)).toBe('opening');
    expect(phaseOf(START, 30)).toBe('middlegame');
    expect(phaseOf('r3k2r/pppq1ppp/2n1bn2/8/8/2N1BN2/PPPQ1PPP/R3K2R w KQkq - 0 9', 16)).toBe(
      'middlegame',
    );
    expect(phaseOf(LUCENA, 80)).toBe('endgame');
  });
});
