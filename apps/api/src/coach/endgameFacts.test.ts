import type { TablebaseCategory, TablebasePosition } from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { endgameFacts } from './endgameFacts.js';

const ROOK_PAWN = '8/8/8/4k3/6K1/7P/8/8 b - - 0 1';

const position = (fen: string, holds: readonly string[]): TablebasePosition => {
  const result = { dtz: null, dtm: null, checkmate: false, stalemate: false };
  const moves = new Chess(fen).moves({ verbose: true }).map((move) => ({
    ...{ uci: move.from + move.to, san: move.san, ...result },
    category: (holds.includes(move.san) ? 'draw' : 'loss') as TablebaseCategory,
  }));
  return { category: 'draw', ...result, moves, source: 'local' };
};

const engine = (probe?: (fen: string) => Promise<TablebasePosition | null>) => ({
  lines: async (fen: string) => {
    const move = new Chess(fen).moves({ verbose: true })[0]!;
    return [{ moves: [move.from + move.to], score: { cp: 0 } }];
  },
  ...(probe && { probe }),
});

describe('endgameFacts', () => {
  it('tells the moves that hold from those that lose, with the method of the same pieces', async () => {
    const probe = async (fen: string) => position(fen, ['Kf6']);
    const facts = await endgameFacts(engine(probe), ROOK_PAWN, 'en');
    expect(facts).toMatchObject({ outcome: 'draw', keep: ['Kf6'] });
    expect(facts!.spoil).toHaveLength(3);
    for (const { reply } of facts!.spoil) expect(reply).toHaveLength(1);
    expect(facts!.method).toContain('rook’s pawn');
  });

  it('finds the lesson when the colours are the other way round', async () => {
    const mirrored = '8/8/7p/6k1/4K3/8/8/8 w - - 0 1';
    const probe = async (fen: string) => position(fen, ['Kf3']);
    expect((await endgameFacts(engine(probe), mirrored, 'fr'))!.method).toContain(ROOK_PAWN);
  });

  it('has nothing to say without a tablebase, with many pieces, or when the probe fails', async () => {
    const failing = () => Promise.reject(new Error('offline'));
    expect(await endgameFacts(engine(), ROOK_PAWN, 'en')).toBeNull();
    expect(await endgameFacts(engine(failing), ROOK_PAWN, 'en')).toBeNull();
    const probe = async (fen: string) => position(fen, []);
    expect(await endgameFacts(engine(probe), new Chess().fen(), 'en')).toBeNull();
  });
});
