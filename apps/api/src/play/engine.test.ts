import type { EnginePool, Maia3Client, UciEngine } from '@sparring/engine';
import { START_FEN, toLichess } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import { poolEngine, type PlayRequest } from './engine.js';

const FEN_AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

function fakePool() {
  const engine = {
    alive: true,
    setOptions: vi.fn(async () => {}),
    analyse: vi.fn(async () => ({ bestMove: 'c7c5', lines: [] })),
  };
  const pool = {
    analyse: vi.fn(async () => ({ bestMove: 'e7e5', lines: [] })),
    withEngine: vi.fn((run: (e: UciEngine) => Promise<unknown>) => run(engine as never)),
  };
  return { pool: pool as unknown as EnginePool, calls: pool, engine };
}

function fakeMaia(policy: () => Promise<unknown>) {
  return { policy: vi.fn(policy) } as unknown as Maia3Client & {
    policy: ReturnType<typeof vi.fn>;
  };
}

const request = (personality: PlayRequest['personality']): PlayRequest => ({
  elo: 1200,
  movetimeMs: 800,
  personality,
  timeControl: { initialMs: 600_000, incrementMs: 0 },
  startFen: START_FEN,
  moves: ['e2e4'],
});

describe('poolEngine', () => {
  it('plays full Stockfish with no strength limit', async () => {
    const { pool, calls, engine } = fakePool();
    const move = await poolEngine(pool).play(FEN_AFTER_E4, request('full'));
    expect(move).toBe('e7e5');
    expect(calls.analyse).toHaveBeenCalledWith(
      FEN_AFTER_E4,
      { limit: { movetimeMs: 800 } },
      'live',
    );
    expect(engine.setOptions).not.toHaveBeenCalled();
  });

  it('plays a human move from Maia-3 at the Lichess rating', async () => {
    const { pool, calls } = fakePool();
    const maia = fakeMaia(async () => [
      { moves: { c7c5: 0.6, e7e5: 0.4 }, wdl: [300, 400, 300], after: {} },
    ]);
    const move = await poolEngine(pool, { maia, random: () => 0.7 }).play(
      FEN_AFTER_E4,
      request('human'),
    );
    expect(move).toBe('e7e5');
    const rating = toLichess(1200, 'rapid');
    expect(maia.policy).toHaveBeenCalledWith([
      { fen: START_FEN, moves: ['e2e4'], eloSelf: rating, eloOppo: rating },
    ]);
    expect(calls.withEngine).not.toHaveBeenCalled();
  });

  it('falls back to limited Stockfish when Maia-3 fails', async () => {
    const { pool, engine } = fakePool();
    const onMaiaError = vi.fn();
    const maia = fakeMaia(async () => {
      throw new Error('down');
    });
    const move = await poolEngine(pool, { maia, onMaiaError }).play(FEN_AFTER_E4, request('human'));
    expect(onMaiaError).toHaveBeenCalledOnce();
    expect(engine.analyse).toHaveBeenCalled();
    expect(move).toBeTruthy();
  });

  it('plays limited Stockfish without a Maia-3 service', async () => {
    const { pool, calls } = fakePool();
    await poolEngine(pool).play(FEN_AFTER_E4, request('human'));
    expect(calls.withEngine).toHaveBeenCalled();
    expect(calls.analyse).not.toHaveBeenCalled();
  });
});
