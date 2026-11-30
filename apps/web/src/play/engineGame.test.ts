import type { GameSnapshot } from '@sparring/shared';
import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import { clockTime, engineGameReducer, hasPlayerMove, initialEngineGame } from './engineGame.js';

const snapshot: GameSnapshot = {
  gameId: 'g1',
  color: 'white',
  rating: 1200,
  timeControl: { initialMs: 60_000, incrementMs: 2_000 },
  startFen: START_FEN,
  setupPlies: 0,
  moves: [],
  clocks: { white: 60_000, black: 60_000, running: null },
  over: null,
  coach: { level: 'off', tone: 'encouraging', lang: 'en' },
  reviews: [],
  comments: [],
};

const started = engineGameReducer(initialEngineGame, {
  type: 'server',
  message: { type: 'game.started', game: snapshot },
  at: 0,
});

describe('engineGameReducer', () => {
  it('starts the opponent clock once both sides have moved', () => {
    const first = engineGameReducer(started, { type: 'move', uci: 'e2e4', at: 100 });
    expect(first.clocks).toMatchObject({ white: 60_000, running: null });
    const reply = engineGameReducer(first, {
      type: 'server',
      message: {
        type: 'engine.move',
        uci: 'e7e5',
        clocks: { white: 60_000, black: 60_000, running: 'white' },
      },
      at: 1_000,
    });
    const second = engineGameReducer(reply, { type: 'move', uci: 'g1f3', at: 6_000 });
    expect(second.clocks).toEqual({ white: 57_000, black: 60_000, running: 'black' });
    expect(second.moves).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });

  it('replaces the moves after a takeback and clears pending flags', () => {
    const pending = engineGameReducer(
      { ...started, moves: ['e2e4', 'e7e5'] },
      { type: 'takeback' },
    );
    expect(pending.takebackPending).toBe(true);
    const done = engineGameReducer(pending, {
      type: 'server',
      message: { type: 'takeback.done', moves: [], clocks: snapshot.clocks },
      at: 0,
    });
    expect(done).toMatchObject({ moves: [], takebackPending: false });
  });

  it('remembers a declined draw until the next move', () => {
    const declined = engineGameReducer(engineGameReducer(started, { type: 'draw.offer' }), {
      type: 'server',
      message: { type: 'draw.declined' },
      at: 0,
    });
    expect(declined).toMatchObject({ drawPending: false, drawDeclined: true });
    expect(engineGameReducer(declined, { type: 'move', uci: 'e2e4', at: 0 }).drawDeclined).toBe(
      false,
    );
  });
});

describe('clockTime', () => {
  it('counts down only the running clock', () => {
    const clocks = { white: 10_000, black: 5_000, running: 'white' as const };
    expect(clockTime(clocks, 1_000, 'white', 4_000)).toBe(7_000);
    expect(clockTime(clocks, 1_000, 'black', 4_000)).toBe(5_000);
    expect(clockTime(clocks, 1_000, 'white', 99_000)).toBe(0);
  });
});

describe('hasPlayerMove', () => {
  it('ignores the moves of the starting opening', () => {
    const game = { ...snapshot, setupPlies: 2 };
    expect(hasPlayerMove(game, ['e2e4', 'e7e5'])).toBe(false);
    expect(hasPlayerMove(game, ['e2e4', 'e7e5', 'g1f3'])).toBe(true);
    expect(hasPlayerMove({ ...snapshot, color: 'black' }, ['e2e4'])).toBe(false);
  });
});
