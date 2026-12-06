import {
  START_FEN,
  offlineGameEnd,
  replay,
  type Analysis,
  type OfflineGame,
  type ServerMessage,
} from '@sparring/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineGameReducer, initialEngineGame } from './engineGame.js';
import { LocalGame, handoverSave, type LocalEngine, type LocalGameDeps } from './localGame.js';

type Setup = Record<string, string | number | boolean>;

/** Plays the scripted moves in order, else the first legal move, with the given score. */
function fakeEngine(script: string[] = [], cp = 0) {
  const searches: { fen: string; limit: unknown; multiPv?: number; setup: Setup }[] = [];
  const engine: LocalEngine & { searches: typeof searches; cp: number } = {
    searches,
    cp,
    analyse: vi.fn((fen: string, options, _onUpdate, setup: Setup = {}) => {
      searches.push({ fen, limit: options.limit, multiPv: options.multiPv, setup });
      const chess = replay(fen, []).chess;
      const move = script.shift() ?? chess.moves({ verbose: true })[0]!.lan;
      const lines = [{ multipv: 1, depth: 10, score: { cp: engine.cp }, pv: [move] }];
      return Promise.resolve<Analysis>({ bestMove: move, lines });
    }),
    stop: vi.fn(),
    terminate: vi.fn(),
  };
  return engine;
}

function harness(engine = fakeEngine()) {
  const sent: ServerMessage[] = [];
  const saves: unknown[] = [];
  const ended: OfflineGame[] = [];
  const deps: LocalGameDeps = {
    engine,
    send: (message) => sent.push(message),
    save: (save) => saves.push(save),
    ended: (game) => ended.push(game),
    random: () => 0.5,
  };
  return { engine, sent, saves, ended, deps, types: () => sent.map((m) => m.type) };
}

const start = {
  type: 'game.start' as const,
  color: 'white' as const,
  rating: 1500,
  timeControl: null,
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('LocalGame', () => {
  it('refuses the games that need the server and plays the rest without its extras', () => {
    const { deps } = harness();
    expect(LocalGame.start({ ...start, revenge: {} }, deps)).toBe('revenge-unavailable');
    expect(LocalGame.start({ ...start, imitate: { scoutId: crypto.randomUUID() } }, deps)).toBe(
      'imitate-unavailable',
    );
    expect(LocalGame.start({ ...start, mode: 'adaptive' }, deps)).toBe('adaptive-unavailable');
    expect(LocalGame.start({ ...start, moves: ['e2e5'] }, deps)).toBe('invalid-position');

    const game = LocalGame.start({ ...start, personality: 'human', opportunity: 'on' }, deps);
    if (typeof game === 'string') throw new Error(game);
    expect(game.snapshot()).toMatchObject({ personality: 'limited', opportunity: 'off' });
  });

  it('answers a move with a strength-limited search after its thinking time', async () => {
    const h = harness();
    const game = LocalGame.start(start, h.deps) as LocalGame;
    game.attach();
    expect(h.types()).toEqual(['game.started']);

    game.handle({ type: 'move', uci: 'e2e4' });
    expect(h.types()).toEqual(['game.started', 'move.ack']);
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.sent.at(-1)).toMatchObject({ type: 'engine.move', uci: expect.any(String) });
    expect(h.engine.searches[0]).toMatchObject({
      setup: { UCI_LimitStrength: true, UCI_Elo: 1500 },
      limit: { movetimeMs: expect.any(Number) },
    });
    expect(h.saves.at(-1)).toMatchObject({ game: { moves: ['e2e4', expect.any(String)] } });
  });

  it('picks among weak moves below the engine limit and searches freely at full strength', async () => {
    const weak = harness();
    const low = LocalGame.start({ ...start, color: 'black', rating: 600 }, weak.deps) as LocalGame;
    low.attach();
    await vi.advanceTimersByTimeAsync(3000);
    expect(weak.engine.searches[0]).toMatchObject({
      setup: { UCI_LimitStrength: false },
      limit: { depth: expect.any(Number) },
      multiPv: 6,
    });

    const strong = harness();
    const full = LocalGame.start(
      { ...start, color: 'black', personality: 'full' },
      strong.deps,
    ) as LocalGame;
    full.attach();
    await vi.advanceTimersByTimeAsync(3000);
    expect(strong.engine.searches[0]).toMatchObject({
      setup: { UCI_LimitStrength: false },
      limit: { movetimeMs: expect.any(Number) },
    });
  });

  it('ends on checkmate and hands over a game the server accepts', async () => {
    const h = harness(fakeEngine(['e7e5', 'd8h4']));
    const game = LocalGame.start(start, h.deps) as LocalGame;
    game.attach();
    game.handle({ type: 'move', uci: 'f2f3' });
    await vi.advanceTimersByTimeAsync(3000);
    game.handle({ type: 'move', uci: 'g2g4' });
    await vi.advanceTimersByTimeAsync(3000);

    expect(h.sent.at(-1)).toMatchObject({
      type: 'game.over',
      over: { result: '0-1', reason: 'checkmate' },
    });
    expect(h.saves.at(-1)).toBeNull();
    expect(h.ended).toHaveLength(1);
    expect(offlineGameEnd(h.ended[0]!)).not.toBeNull();
    game.handle({ type: 'move', uci: 'a2a3' });
    expect(h.sent.at(-1)).toEqual({ type: 'error', code: 'game-over' });
  });

  it('runs the clocks once both sides moved and flags the player', async () => {
    const h = harness();
    const game = LocalGame.start(
      { ...start, timeControl: { initialMs: 60_000, incrementMs: 2000 } },
      h.deps,
    ) as LocalGame;
    game.attach();
    game.handle({ type: 'move', uci: 'e2e4' });
    await vi.advanceTimersByTimeAsync(3000);
    const before = game.snapshot().clocks!;
    expect(before).toMatchObject({ black: 60_000, running: 'white' });
    expect(before.white).toBeLessThan(60_000);

    await vi.advanceTimersByTimeAsync(10_000);
    game.handle({ type: 'move', uci: 'd2d4' });
    expect(h.sent.at(-1)).toMatchObject({
      type: 'move.ack',
      clocks: { white: before.white - 10_000 + 2000, running: 'black' },
    });
    await vi.advanceTimersByTimeAsync(3000);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.sent.at(-1)).toMatchObject({
      type: 'game.over',
      over: { result: '0-1', reason: 'timeout' },
    });
    expect(offlineGameEnd(h.ended[0]!)).not.toBeNull();
  });

  it('takes back the player move and the reply', async () => {
    const h = harness();
    const game = LocalGame.start(start, h.deps) as LocalGame;
    game.attach();
    game.handle({ type: 'takeback' });
    expect(h.sent.at(-1)).toEqual({ type: 'error', code: 'invalid-move' });

    game.handle({ type: 'move', uci: 'e2e4' });
    await vi.advanceTimersByTimeAsync(3000);
    game.handle({ type: 'takeback' });
    expect(h.sent.at(-1)).toMatchObject({ type: 'takeback.done', moves: [] });

    game.handle({ type: 'move', uci: 'd2d4' });
    game.handle({ type: 'takeback' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.types().filter((t) => t === 'engine.move')).toHaveLength(1);
  });

  it('accepts a draw when the engine stands worse and declines it otherwise', async () => {
    // The score is the side to move's: the player's, so the engine stands worse.
    const losing = harness(fakeEngine([], 300));
    const game = LocalGame.start(start, losing.deps) as LocalGame;
    game.attach();
    game.handle({ type: 'draw.offer' });
    await vi.advanceTimersByTimeAsync(0);
    expect(losing.sent.at(-1)).toMatchObject({
      type: 'game.over',
      over: { result: '1/2-1/2', reason: 'agreement' },
    });

    const fine = harness(fakeEngine([], 50));
    const other = LocalGame.start(start, fine.deps) as LocalGame;
    other.attach();
    other.handle({ type: 'move', uci: 'e2e4' });
    other.handle({ type: 'draw.offer' });
    await vi.advanceTimersByTimeAsync(0);
    expect(fine.types()).not.toContain('draw.declined');
    await vi.advanceTimersByTimeAsync(3000);
    expect(fine.types().slice(-2)).toEqual(['engine.move', 'draw.declined']);
  });

  it('answers a draw offer after a move or drops it after a takeback that cancelled its search', async () => {
    const engine = fakeEngine([], 50);
    const search = engine.analyse;
    let cancel: (() => void) | null = null;
    let hold = false;
    engine.analyse = vi.fn((...args: Parameters<typeof search>) => {
      cancel?.();
      cancel = null;
      if (!hold) return search(...args);
      hold = false;
      return new Promise<Analysis | null>((resolve) => (cancel = () => resolve(null)));
    });
    engine.stop = vi.fn(() => cancel?.());
    const h = harness(engine);
    const game = LocalGame.start(start, h.deps) as LocalGame;
    game.attach();
    game.handle({ type: 'move', uci: 'e2e4' });
    await vi.advanceTimersByTimeAsync(3000);

    hold = true;
    game.handle({ type: 'draw.offer' });
    game.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.types().slice(-2)).toEqual(['engine.move', 'draw.declined']);

    hold = true;
    game.handle({ type: 'draw.offer' });
    game.handle({ type: 'takeback' });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.types().at(-1)).toBe('takeback.done');
    game.handle({ type: 'draw.offer' });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.types().at(-1)).toBe('draw.declined');
  });

  it('carries on from its save, with the time spent away on the clock', async () => {
    const h = harness();
    const game = LocalGame.start(
      { ...start, timeControl: { initialMs: 60_000, incrementMs: 0 } },
      h.deps,
    ) as LocalGame;
    game.attach();
    game.handle({ type: 'move', uci: 'e2e4' });
    await vi.advanceTimersByTimeAsync(3000);
    const save = h.saves.at(-1) as Parameters<typeof LocalGame.resume>[0];
    game.dispose();

    vi.advanceTimersByTime(20_000);
    const back = harness();
    LocalGame.resume(save, back.deps)!.attach();
    expect(back.sent[0]).toMatchObject({
      type: 'game.started',
      game: {
        gameId: game.id,
        moves: save.game.moves,
        clocks: { white: 60_000 - (Date.now() - save.turnStartedAt) },
      },
    });

    vi.advanceTimersByTime(90_000);
    const late = harness();
    LocalGame.resume(save, late.deps)!.attach();
    await vi.advanceTimersByTimeAsync(0);
    expect(late.sent.at(-1)).toMatchObject({ type: 'game.over', over: { reason: 'timeout' } });
  });
});

describe('handoverSave', () => {
  it('keeps the server id and moves and stops the clock work the browser cannot do', () => {
    let state = engineGameReducer(initialEngineGame, {
      type: 'server',
      at: 0,
      message: {
        type: 'game.started',
        game: {
          gameId: 'b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20',
          color: 'white',
          rating: 1400,
          personality: 'human',
          opportunity: 'on',
          opportunities: [],
          timeControl: { initialMs: 60_000, incrementMs: 0 },
          startFen: START_FEN,
          setupPlies: 0,
          moves: ['e2e4', 'e7e5'],
          clocks: { white: 50_000, black: 40_000, running: 'white' },
          over: null,
          coach: { level: 'off', tone: 'encouraging', lang: 'en' },
          reviews: [],
          comments: [],
          revenge: null,
        },
      },
    });
    state = engineGameReducer(state, { type: 'move', uci: 'g1f3', at: 5000 });

    const save = handoverSave(state, 7000, Date.UTC(2026, 11, 4))!;
    expect(save.game).toMatchObject({
      gameId: 'b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b20',
      personality: 'limited',
      opportunity: 'off',
      moves: ['e2e4', 'e7e5', 'g1f3'],
    });
    expect(save.clocks).toEqual({ white: 45_000, black: 38_000 });
    expect(handoverSave(initialEngineGame, 0, 0)).toBeNull();
  });

  it('uploads the moves played on the server as part of the game', () => {
    const state = engineGameReducer(initialEngineGame, {
      type: 'server',
      at: 0,
      message: {
        type: 'game.started',
        game: {
          gameId: 'b1f3c3d0-6a8e-4d55-9c39-6a7a3f4f1b21',
          color: 'white',
          rating: 1400,
          personality: 'limited',
          opportunity: 'off',
          opportunities: [],
          timeControl: null,
          startFen: START_FEN,
          setupPlies: 0,
          moves: ['e2e4', 'e7e5'],
          clocks: null,
          over: null,
          coach: { level: 'off', tone: 'encouraging', lang: 'en' },
          reviews: [],
          comments: [],
          revenge: null,
        },
      },
    });
    const h = harness();
    const game = LocalGame.resume(handoverSave(state, 0, Date.UTC(2026, 11, 4))!, h.deps)!;
    game.attach();
    game.handle({ type: 'resign' });
    expect(h.ended).toMatchObject([{ setupPlies: 0, moves: ['e2e4', 'e7e5'] }]);
  });
});
