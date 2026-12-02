import { describe, expect, it } from 'vitest';
import type { ExplorerPosition } from './explorer.js';
import {
  lineMoves,
  pgnMoves,
  positionAfter,
  repertoireCoverage,
  unreachableMoves,
  type RepertoireMove,
} from './repertoire.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -';

describe('lineMoves', () => {
  it('marks the repertoire side as own', () => {
    expect(lineMoves('white', ['e2e4', 'e7e5'])).toEqual([
      { position: START, uci: 'e2e4', san: 'e4', own: true },
      { position: AFTER_E4, uci: 'e7e5', san: 'e5', own: false },
    ]);
    expect(lineMoves('black', ['e2e4'])?.[0]?.own).toBe(false);
  });

  it('refuses an illegal line', () => {
    expect(lineMoves('white', ['e2e5'])).toBeNull();
  });
});

describe('pgnMoves', () => {
  it('reads every variation once and skips illegal moves', () => {
    const moves = pgnMoves(
      'black',
      '1. e4 (1. d4 d5 2. c4 e6) 1... c6 2. d4 d5 3. Nc3 (3. e5 Bf5) dxe4 *\n\n1. e4 c6 2. Ke8 *',
    );
    expect(moves.map((m) => m.san)).toEqual([
      'e4',
      'c6',
      'd4',
      'd5',
      'Nc3',
      'dxe4',
      'e5',
      'Bf5',
      'd4',
      'd5',
      'c4',
      'e6',
    ]);
    expect(moves.filter((m) => m.own).map((m) => m.san)).toEqual([
      'c6',
      'd5',
      'dxe4',
      'Bf5',
      'd5',
      'e6',
    ]);
  });

  it('skips games from a set-up position', () => {
    expect(
      pgnMoves('white', '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *'),
    ).toEqual([]);
  });
});

describe('unreachableMoves', () => {
  it('finds the moves cut off from the start', () => {
    const line = lineMoves('white', ['e2e4', 'e7e5', 'g1f3'])!;
    expect(unreachableMoves(line)).toEqual([]);
    expect(unreachableMoves(line.slice(1)).map((m) => m.san)).toEqual(['e5', 'Nf3']);
  });
});

describe('repertoireCoverage', () => {
  const stats = (moves: [string, string, number][]): ExplorerPosition => ({
    white: moves.reduce((sum, [, , n]) => sum + n, 0),
    draws: 0,
    black: 0,
    opening: null,
    moves: moves.map(([uci, san, n]) => ({
      uci,
      san,
      white: n,
      draws: 0,
      black: 0,
      averageRating: null,
      opening: null,
    })),
  });
  const explorer: Record<string, ExplorerPosition> = {
    [AFTER_E4]: stats([
      ['e7e5', 'e5', 50],
      ['c7c5', 'c5', 40],
      ['a7a6', 'a6', 5],
      ['h7h5', 'h5', 0.5],
    ]),
  };
  const lookup = async (position: string) => explorer[position] ?? null;

  it('lists missing replies and own moves by share', async () => {
    const moves: RepertoireMove[] = lineMoves('white', ['e2e4', 'e7e5'])!;
    const coverage = await repertoireCoverage('white', moves, lookup);
    expect(
      coverage.gaps.map((g) => [g.kind, g.move?.san ?? null, Number(g.share.toFixed(3))]),
    ).toEqual([
      ['choose', null, 0.524],
      ['reply', 'c5', 0.419],
      ['reply', 'a6', 0.052],
    ]);
    expect(coverage.covered).toBeCloseTo(0.5 / 95.5, 6);
  });

  it('counts every line that transposes into an unprepared position', async () => {
    const at = (line: string[]) => line.reduce(positionAfter, START);
    const table: Record<string, ExplorerPosition> = {
      [at(['d2d4'])]: stats([
        ['g8f6', 'Nf6', 60],
        ['e7e6', 'e6', 40],
      ]),
      [at(['d2d4', 'g8f6', 'c2c4'])]: stats([['e7e6', 'e6', 1]]),
      [at(['d2d4', 'e7e6', 'c2c4'])]: stats([['g8f6', 'Nf6', 1]]),
      [at(['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3'])]: stats([
        ['d7d5', 'd5', 1],
        ['b7b6', 'b6', 1],
      ]),
    };
    const moves = [
      ...lineMoves('white', ['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g1f3'])!,
      ...lineMoves('white', ['d2d4', 'e7e6', 'c2c4', 'g8f6', 'g1f3'])!,
    ];
    const coverage = await repertoireCoverage('white', moves, async (p) => table[p] ?? null);
    expect(coverage.gaps.map((g) => [g.move?.san, g.share])).toEqual([
      ['d5', 0.5],
      ['b6', 0.5],
    ]);
    expect(coverage.covered).toBeCloseTo(0, 6);
  });

  it('asks for the first move of an empty repertoire', async () => {
    const coverage = await repertoireCoverage('white', [], lookup);
    expect(coverage).toEqual({
      covered: 0,
      gaps: [{ line: [], position: START, kind: 'choose', move: null, share: 1 }],
    });
  });
});
