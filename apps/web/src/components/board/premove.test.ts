import { describe, expect, it } from 'vitest';
import { premoveDests } from './premove.js';

const sorted = (squares: string[] | undefined) => [...(squares ?? [])].sort();

describe('premoveDests', () => {
  it('stops a line at the first piece, keeping that square', () => {
    const fen = '4k3/8/8/3p4/8/1B6/2P5/4K3 b - - 0 1';
    expect(sorted(premoveDests(fen, 'white').get('b3'))).toEqual(
      ['a2', 'a4', 'c4', 'c2', 'd5'].sort(),
    );
  });

  it('pushes a pawn only through empty squares but keeps both captures', () => {
    const fen = '4k3/8/8/8/8/4n3/4P3/4K3 b - - 0 1';
    expect(sorted(premoveDests(fen, 'white').get('e2'))).toEqual(['d3', 'f3']);
    expect(sorted(premoveDests('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', 'white').get('e2'))).toEqual([
      'd3',
      'e3',
      'e4',
      'f3',
    ]);
  });

  it('offers castling only with the right and a clear path', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3KB1R b KQkq - 0 1';
    const king = premoveDests(fen, 'white').get('e1');
    expect(king).toContain('c1');
    expect(king).not.toContain('g1');
  });
});
