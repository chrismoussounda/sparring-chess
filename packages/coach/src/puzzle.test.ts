import { describe, expect, it } from 'vitest';
import { buildPuzzle, type LinesAt } from './puzzle.js';
import type { EngineLine } from './report.js';

const line = (moves: string[], score: EngineLine['score']): EngineLine => ({ moves, score });

const engine =
  (positions: Record<string, EngineLine[]>): LinesAt =>
  async (fen) => {
    const key = fen.split(' ').slice(0, 2).join(' ');
    const lines = positions[key];
    if (!lines) throw new Error(`no lines for ${key}`);
    return lines;
  };

// White wins the queen on d5.
const QUEEN = '4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1';
const afterRxd5 = '8/4k3/8/3R4/8/8/8/4K3 w';

describe('buildPuzzle', () => {
  it('stops once the gain is in and names it', async () => {
    const puzzle = await buildPuzzle(
      QUEEN,
      'e1e2',
      [line(['d1d5', 'e8e7'], { cp: 900 }), line(['e1e2', 'd5e5'], { cp: -900 })],
      engine({
        [afterRxd5]: [line(['d5d4', 'e7e6'], { cp: 1000 }), line(['d5a5', 'e7e6'], { cp: 990 })],
      }),
    );
    expect(puzzle).toMatchObject({
      line: ['d1d5'],
      goal: 'material',
      lost: false,
      skip: false,
    });
    expect(puzzle!.steps).toEqual([
      [
        { uci: 'd1d5', win: 96.5 },
        { uci: 'e1e2', win: 3.5 },
      ],
    ]);
  });

  it('keeps a later move that is the only good one', async () => {
    const puzzle = await buildPuzzle(
      QUEEN,
      'e1e2',
      [line(['d1d5', 'e8e7'], { cp: 900 })],
      engine({
        [afterRxd5]: [line(['d5d4', 'e7e6'], { cp: 1000 }), line(['d5a5', 'e7e6'], { cp: 0 })],
        '8/8/4k3/8/3R4/8/8/4K3 w': [
          line(['d4d1', 'e6e5'], { cp: 1000 }),
          line(['d4d2', 'e6e5'], { cp: 1000 }),
        ],
      }),
    );
    expect(puzzle!.line).toEqual(['d1d5', 'e8e7', 'd5d4']);
    expect(puzzle!.steps).toHaveLength(2);
  });

  it('runs a short mate to the end', async () => {
    const puzzle = await buildPuzzle(
      '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1',
      'g1f1',
      [line(['a1a8'], { mate: 1 }), line(['g1f1'], { cp: 500 })],
      engine({}),
    );
    expect(puzzle).toMatchObject({ line: ['a1a8'], goal: 'mate', mateIn: 1 });
  });

  it('labels a position that was already lost', async () => {
    const puzzle = await buildPuzzle(
      '5r2/8/5P1k/5K2/8/8/8/8 w - - 17 65',
      'f5e6',
      [line(['f5e5'], { cp: -411 }), line(['f6f7'], { cp: -411 }), line(['f5e6'], { cp: -411 })],
      engine({}),
    );
    // The owner's rook-against-pawn ending: the game move scores like the best one.
    expect(puzzle).toMatchObject({ goal: 'defend', lost: true, skip: true });
  });

  it('asks to keep the balance in an equal position', async () => {
    const puzzle = await buildPuzzle(
      QUEEN,
      'e1e2',
      [line(['d1d2', 'd5e5'], { cp: 20 }), line(['e1e2', 'd5e5'], { cp: -200 })],
      engine({
        '4k3/8/8/4q3/8/8/3R4/4K3 w': [
          line(['e1f2', 'e8e7'], { cp: 20 }),
          line(['e1d1', 'e8e7'], { cp: 10 }),
        ],
      }),
    );
    expect(puzzle).toMatchObject({ goal: 'equality', skip: false });
  });

  it.each([
    [900, 'win'],
    [300, 'advantage'],
  ] as const)('asks a %d cp quiet line to %s', async (cp, goal) => {
    const puzzle = await buildPuzzle(
      QUEEN,
      'e1e2',
      [line(['e1f2', 'e8e7'], { cp }), line(['e1e2', 'd5e5'], { cp: -900 })],
      engine({
        '8/4k3/8/3q4/8/8/5K2/3R4 w': [
          line(['f2g3', 'e7e6'], { cp }),
          line(['f2e3', 'e7e6'], { cp: cp - 10 }),
        ],
      }),
    );
    expect(puzzle).toMatchObject({ line: ['e1f2'], goal });
  });
});
