import type { IndexedPosition, UnindexedGame } from '@sparring/db';
import { describe, expect, it } from 'vitest';
import { indexPositions } from './positions.js';

const game = (n: number): UnindexedGame => ({
  id: `g${n}`,
  playerId: 'p',
  pgn: n === 0 ? 'not a game' : `[Result "1-0"]\n\n1. e4 e5 2. Nf3 1-0`,
});

describe('indexPositions', () => {
  it('indexes every waiting game in batches, unreadable ones included', async () => {
    const waiting = Array.from({ length: 120 }, (_, n) => game(n));
    const saved = new Map<string, IndexedPosition[]>();
    const result = await indexPositions({
      unindexedGames: async (limit) => waiting.filter((g) => !saved.has(g.id)).slice(0, limit),
      savePositions: async (g, positions) => {
        saved.set(g.id, positions);
      },
    });
    expect(result).toEqual({ indexed: 120, players: ['p'] });
    expect(saved.get('g0')).toEqual([]);
    expect(saved.get('g1')?.map((p) => p.san)).toEqual(['e4', 'e5', 'Nf3']);
  });
});
