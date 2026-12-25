import type { EnginePool, Maia3Client, UciEngine } from '@sparring/engine';
import { START_FEN, toLichess, type ExplorerPosition } from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { LichessNotConnected } from '../lichess/queue.js';
import { bookMove, lineMove, poolEngine, type PlayRequest } from './engine.js';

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
  const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];

  it('follows the past game while this one is on its line', () => {
    expect(lineMove(line, FEN_AFTER_E4)).toBe('e7e5');
    expect(lineMove(line, fenAfter(['d2d4']))).toBeNull();
    expect(lineMove(line, fenAfter(line))).toBeNull();
  });

  it('finds the line again after a transposition', () => {
    expect(
      lineMove(
        ['g1f3', 'g8f6', 'd2d4', 'd7d5', 'c2c4'],
        fenAfter(['d2d4', 'd7d5', 'g1f3', 'g8f6']),
      ),
    ).toBe('c2c4');
  });
});

function fenAfter(moves: string[]): string {
  const chess = new Chess();
  for (const uci of moves) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return chess.fen();
}

const book = (moves: [string, number][]): ExplorerPosition => ({
  white: 0,
  draws: moves.reduce((sum, [, games]) => sum + games, 0),
  black: 0,
  opening: null,
  moves: moves.map(([uci, games]) => ({
    uci,
    san: uci,
    white: 0,
    draws: games,
    black: 0,
    averageRating: null,
    opening: null,
  })),
});

describe('bookMove', () => {
  // The past game went 1.e4 c5 2.Nf3 d6; this one went 1.e4 e6.
  const line = ['e2e4', 'c7c5', 'g1f3', 'd7d6'];
  const fen = fenAfter(['e2e4', 'e7e6']);

  it('plays the move players make that comes closest to the past line', () => {
    expect(
      bookMove(
        book([
          ['d2d4', 800],
          ['g1f3', 150],
          ['d2d3', 50],
        ]),
        fen,
        2,
        line,
      ),
    ).toBe('g1f3');
  });

  it('goes back onto the line through a transposition', () => {
    const line = ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3'];
    const fen = fenAfter(['c2c4', 'e7e6', 'd2d4', 'd7d5']);
    expect(
      bookMove(
        book([
          ['g1f3', 500],
          ['b1c3', 300],
          ['c4d5', 200],
        ]),
        fen,
        4,
        line,
      ),
    ).toBe('b1c3');
  });

  it('leaves out moves too rare at the rating', () => {
    expect(
      bookMove(
        book([
          ['d2d4', 990],
          ['g1f3', 10],
        ]),
        fen,
        2,
        line,
      ),
    ).toBe('d2d4');
  });

  it('says the opening is over when few players reached the position', () => {
    expect(bookMove(book([['g1f3', 20]]), fen, 2, line)).toBeNull();
  });
});

describe('poolEngine steering', () => {
  const line = ['e2e4', 'c7c5', 'g1f3', 'd7d6'];
  const fen = fenAfter(['e2e4', 'e7e6']);
  const steered = { ...request('limited'), moves: ['e2e4', 'e7e6'], steer: { line } };

  it('follows the past line without asking the explorer', async () => {
    const { pool } = fakePool();
    const explorer = vi.fn();
    const move = await poolEngine(pool, { explorer }).play(FEN_AFTER_E4, {
      ...request('limited'),
      steer: { line },
    });
    expect(move).toEqual({ uci: 'c7c5', steer: 'line' });
    expect(explorer).not.toHaveBeenCalled();
  });

  it("asks the explorer at the opponent's rating and time control off the line", async () => {
    const { pool, calls } = fakePool();
    const explorer = vi.fn(async () =>
      book([
        ['d2d4', 800],
        ['g1f3', 200],
      ]),
    );
    const move = await poolEngine(pool, { explorer }).play(fen, steered);
    expect(move).toEqual({ uci: 'g1f3', steer: 'book' });
    expect(explorer).toHaveBeenCalledWith({
      fen,
      rating: toLichess(1200, 'rapid'),
      speeds: ['rapid'],
    });
    expect(calls.analyse).not.toHaveBeenCalled();
  });

  it('plays its own move, marked off the target, once the opening is over', async () => {
    const { pool } = fakePool();
    const explorer = vi.fn(async () => book([['g1f3', 10]]));
    const move = await poolEngine(pool, { explorer }).play(fen, steered);
    expect(move).toEqual({ uci: 'c7c5', steer: 'off' });
  });

  it('stops asking the explorer a few plies past the mistake', async () => {
    const { pool } = fakePool();
    const explorer = vi.fn();
    const moves = ['e2e4', 'e7e6', 'd2d4', 'd7d5', 'b1c3', 'g8f6', 'c1g5', 'f8e7'];
    const move = await poolEngine(pool, { explorer }).play(fenAfter(moves), {
      ...steered,
      moves,
    });
    expect(move).toEqual({ uci: 'c7c5', steer: 'off' });
    expect(explorer).not.toHaveBeenCalled();
  });

  it('plays as without an explorer while no Lichess account is connected', async () => {
    const { pool } = fakePool();
    const onExplorerError = vi.fn();
    const waiting = poolEngine(pool, {
      explorer: async () => Promise.reject(new LichessNotConnected('the Lichess explorer')),
      onExplorerError,
    });
    expect(await waiting.play(fen, steered)).toEqual({ uci: 'c7c5', steer: 'off' });
    expect(onExplorerError).not.toHaveBeenCalled();
  });

  it('falls back to its own move, not marked, when the explorer fails or is slow', async () => {
    const { pool } = fakePool();
    const onExplorerError = vi.fn();
    const failing = poolEngine(pool, {
      explorer: async () => Promise.reject(new Error('down')),
      onExplorerError,
    });
    expect(await failing.play(fen, steered)).toEqual({ uci: 'c7c5' });
    expect(onExplorerError).toHaveBeenCalled();

    vi.useFakeTimers();
    try {
      const slow = poolEngine(pool, { explorer: () => new Promise(() => {}) }).play(fen, steered);
      await vi.advanceTimersByTimeAsync(2000);
      expect(await slow).toEqual({ uci: 'c7c5' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays as usual without an explorer', async () => {
    const { pool } = fakePool();
    expect(await poolEngine(pool).play(fen, steered)).toEqual({ uci: 'c7c5', steer: 'off' });
  });
});

describe('poolEngine imitation', () => {
  const style = { aggression: 0, tradeTendency: 0 };

  it("plays the scouted player's own opening move", async () => {
    const { pool } = fakePool();
    const tree = vi.fn(async () => [{ uci: 'c7c5', white: 2, draws: 0, black: 3 }]);
    const move = await poolEngine(pool).play(FEN_AFTER_E4, {
      ...request('human'),
      imitate: { tree, style, rating: null },
    });
    expect(move).toEqual({ uci: 'c7c5', tree: true });
    expect(tree).toHaveBeenCalledWith('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  });

  it('leans Maia toward their style off their book', async () => {
    const fen = 'r1bqkb1r/ppp2ppp/3p4/4n3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1';
    const { pool } = fakePool();
    const maia = fakeMaia(async () => [
      { moves: { f3e5: 0.2, d2d4: 0.8 }, wdl: [300, 400, 300], after: {} },
    ]);
    const tree = vi.fn(async () => [{ uci: 'b1c3', white: 1, draws: 0, black: 0 }]);
    const play = (imitate?: PlayRequest['imitate']) =>
      poolEngine(pool, { maia, random: () => 0.3 }).play(fen, { ...request('human'), imitate });
    expect(await play()).toEqual({ uci: 'd2d4' });
    expect(await play({ tree, style: { aggression: 1, tradeTendency: 1 }, rating: null })).toEqual({
      uci: 'f3e5',
    });
  });

  it("gives Maia the scouted player's own rating", async () => {
    const { pool } = fakePool();
    const maia = fakeMaia(async () => [{ moves: { e7e5: 1 }, wdl: [300, 400, 300], after: {} }]);
    await poolEngine(pool, { maia }).play(FEN_AFTER_E4, {
      ...request('human'),
      imitate: { tree: async () => [], style, rating: 1650 },
    });
    expect(maia.policy).toHaveBeenCalledWith([expect.objectContaining({ eloSelf: 1650 })]);
  });
});
