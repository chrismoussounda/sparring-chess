import type { MistakeDraft } from '@sparring/db';
import { describe, expect, it } from 'vitest';
import type { GameAnalysis, PlyResult } from './analyse.js';
import { withPuzzles } from './puzzles.js';

const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
const draft = { ply: 1, fen, played: 'g1f1' } as MistakeDraft;
const ply = {
  ply: 1,
  fen,
  uci: 'g1f1',
  linesBefore: [
    { moves: ['a1a8'], score: { mate: 1 } },
    { moves: ['g1f1'], score: { cp: 500 } },
  ],
} as unknown as PlyResult;

describe('withPuzzles', () => {
  it('adds the puzzle built from the lines before the mistake', async () => {
    const provider = { lines: async () => [] };
    const [result] = await withPuzzles([draft], { plies: [ply] } as GameAnalysis, provider);
    expect(result!.puzzle).toMatchObject({ line: ['a1a8'], goal: 'mate', mateIn: 1 });
  });

  it('keeps the mistake without a puzzle when a search fails', async () => {
    const quiet = {
      ...ply,
      linesBefore: [{ moves: ['a1a2', 'h7h6'], score: { cp: 300 } }],
    } as unknown as PlyResult;
    const provider = {
      lines: async () => {
        throw new Error('engine timed out');
      },
    };
    expect(await withPuzzles([draft], { plies: [quiet] } as GameAnalysis, provider)).toEqual([
      draft,
    ]);
  });

  it('leaves a draft without its ply unchanged', async () => {
    const provider = { lines: async () => [] };
    const other = { ...draft, ply: 5 };
    expect(await withPuzzles([other], { plies: [ply] } as GameAnalysis, provider)).toEqual([other]);
  });
});
