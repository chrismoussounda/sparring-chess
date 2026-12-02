import type { EnginePool, Maia3Client, UciEngine } from '@sparring/engine';
import { START_FEN, toLichess } from '@sparring/shared';
import { describe, expect, it, vi } from 'vitest';
import { lineMove, poolEngine, type PlayRequest } from './engine.js';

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
    expect(move).toEqual({ uci: 'e7e5' });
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
    expect(move).toEqual({ uci: 'e7e5' });
    const rating = toLichess(1200, 'rapid');
    expect(maia.policy).toHaveBeenCalledWith([
      { fen: START_FEN, moves: ['e2e4'], eloSelf: rating, eloOppo: rating },
    ]);
    expect(calls.withEngine).not.toHaveBeenCalled();
  });

  it("gives Maia the player's own rating as the opponent's", async () => {
    const { pool } = fakePool();
    const maia = fakeMaia(async () => [{ moves: { e7e5: 1 }, wdl: [300, 400, 300], after: {} }]);
    await poolEngine(pool, { maia }).play(FEN_AFTER_E4, {
      ...request('human'),
      playerRating: 1650,
    });
    const rating = toLichess(1200, 'rapid');
    expect(maia.policy).toHaveBeenCalledWith([
      { fen: START_FEN, moves: ['e2e4'], eloSelf: rating, eloOppo: 1650 },
    ]);
  });

  it('falls back to limited Stockfish, marked as a stand-in, when Maia-3 fails', async () => {
    const { pool, engine } = fakePool();
    const onMaiaError = vi.fn();
    const maia = fakeMaia(async () => {
      throw new Error('down');
    });
    const move = await poolEngine(pool, { maia, onMaiaError }).play(FEN_AFTER_E4, request('human'));
    expect(onMaiaError).toHaveBeenCalledOnce();
    expect(engine.analyse).toHaveBeenCalled();
    expect(move).toMatchObject({ standIn: true });
  });

  it('plays limited Stockfish without a Maia-3 service', async () => {
    const { pool, calls } = fakePool();
    const move = await poolEngine(pool).play(FEN_AFTER_E4, request('human'));
    expect(move).toMatchObject({ standIn: true });
    expect(calls.withEngine).toHaveBeenCalled();
    expect(calls.analyse).not.toHaveBeenCalled();
  });
});

describe('poolEngine.offer', () => {
  // Black to move; Ke8 walks into Nc7+, forking the king and the rook.
  const FORK = 'r4k2/8/8/3N4/8/8/8/4K3 b - - 0 1';
  const offerRequest = {
    elo: 1200,
    level: 'normal' as const,
    timeControl: null,
    startFen: FORK,
    moves: [],
  };

  function forkPool() {
    const { pool, calls } = fakePool();
    calls.analyse.mockImplementation((async (fen: string) =>
      fen === FORK
        ? {
            bestMove: 'f8f7',
            lines: [
              { pv: ['f8f7', 'd5c7'], score: { cp: 100 } },
              { pv: ['f8e8', 'd5c7'], score: { cp: -200 } },
            ],
          }
        : {
            bestMove: 'd5c7',
            lines: [{ pv: ['d5c7', 'e8d7', 'c7a8'], score: { cp: 200 } }],
          }) as never);
    return { pool, calls };
  }

  it('hands over a natural gift and grades it with Maia', async () => {
    const { pool, calls } = forkPool();
    const maia = fakeMaia(async () => [
      { moves: { f8f7: 0.5, f8e8: 0.2 } },
      { moves: { d5c7: 0.6 } },
    ]);
    const chance = await poolEngine(pool, { maia }).offer(FORK, offerRequest);
    expect(chance).toMatchObject({
      uci: 'f8e8',
      reply: 'd5c7',
      theme: 'fork',
      naturalness: 0.2,
      findProbability: 0.6,
    });
    expect(calls.analyse).toHaveBeenCalledTimes(2);
    expect(maia.policy.mock.calls[0]![0]).toHaveLength(2);
  });

  it("reads the gift at the opponent's rating and the reply at the player's", async () => {
    const { pool } = forkPool();
    const maia = fakeMaia(async () => [{ moves: { f8e8: 0.2 } }, { moves: { d5c7: 0.6 } }]);
    await poolEngine(pool, { maia }).offer(FORK, { ...offerRequest, playerRating: 1650 });
    const rating = toLichess(1200, null);
    expect(maia.policy.mock.calls[0]![0]).toMatchObject([
      { eloSelf: rating, eloOppo: 1650 },
      { eloSelf: 1650, eloOppo: rating },
    ]);
  });

  it('still offers the chance when Maia fails', async () => {
    const { pool } = forkPool();
    const onMaiaError = vi.fn();
    const maia = fakeMaia(async () => Promise.reject(new Error('down')));
    const chance = await poolEngine(pool, { maia, onMaiaError }).offer(FORK, offerRequest);
    expect(chance).toMatchObject({ uci: 'f8e8', theme: 'fork' });
    expect(chance).not.toHaveProperty('naturalness');
    expect(onMaiaError).toHaveBeenCalled();
  });

  it('offers nothing when no move gives a chance of the right size', async () => {
    const { pool, calls } = fakePool();
    calls.analyse.mockImplementation((async () => ({
      bestMove: 'f8f7',
      lines: [{ pv: ['f8f7'], score: { cp: 100 } }],
    })) as never);
    expect(await poolEngine(pool).offer(FORK, offerRequest)).toBeNull();
    expect(calls.analyse).toHaveBeenCalledTimes(1);
  });
});

describe('lineMove', () => {
  const steer = { line: ['e2e4', 'e7e5', 'g1f3'], goal: { fen: START_FEN, ply: 3 } };

  it('follows the past game while this one is on its line', () => {
    expect(lineMove(steer, START_FEN, ['e2e4'])).toBe('e7e5');
    expect(lineMove(steer, START_FEN, ['d2d4'])).toBeNull();
    expect(lineMove(steer, START_FEN, ['e2e4', 'e7e5', 'g1f3'])).toBeNull();
  });
});

describe('poolEngine steering', () => {
  const afterE4C5 = 'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const goal = { fen: 'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2', ply: 3 };

  it('leaves the line for the fair move closest to the target', async () => {
    const { pool, calls } = fakePool();
    calls.analyse.mockResolvedValueOnce({
      bestMove: 'd2d4',
      lines: [
        { pv: ['d2d4'], score: { cp: 40 } },
        { pv: ['g1f3'], score: { cp: 20 } },
        { pv: ['a2a4'], score: { cp: -300 } },
      ],
    } as never);
    const move = await poolEngine(pool).play(afterE4C5, {
      ...request('limited'),
      moves: ['e2e4', 'c7c5'],
      steer: { line: ['e2e4', 'e7e5'], goal },
    });
    expect(move).toEqual({ uci: 'g1f3' });
  });
});
