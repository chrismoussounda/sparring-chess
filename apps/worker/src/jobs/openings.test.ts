import { describe, expect, it } from 'vitest';
import { renamedOpenings } from './openings.js';

const row = {
  id: 'g1',
  playerId: 'p1',
  pgn: '[Result "*"]\n\n1. e4 e5 2. Nf3 *',
  openingEco: 'C40',
  openingName: 'Kings Pawn Opening Kings Knight Variation',
};

describe('renamedOpenings', () => {
  it('names a game from its moves', () => {
    expect(renamedOpenings([row])).toEqual([
      { ...row, openingEco: 'C40', openingName: "King's Knight Opening" },
    ]);
  });

  it('leaves games that already have the name or cannot be named', () => {
    expect(
      renamedOpenings([
        { ...row, openingName: "King's Knight Opening" },
        { ...row, pgn: '[FEN "4k3/8/8/8/8/8/8/4K3 w - - 0 1"]\n[SetUp "1"]\n\n1. Ke2 *' },
      ]),
    ).toEqual([]);
  });
});
