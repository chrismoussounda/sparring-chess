import type { GameSnapshot, GuideQuestion, ServerMessage } from '@sparring/shared';
import { START_FEN } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import {
  clockTime,
  engineGameReducer,
  hasPlayerMove,
  initialEngineGame,
  playedSpan,
  playerMoveCount,
} from './engineGame.js';

const snapshot: GameSnapshot = {
  gameId: 'g1',
  color: 'white',
  rating: 1200,
  personality: 'limited',
  opportunity: 'off',
  opportunities: [],
  timeControl: { initialMs: 60_000, incrementMs: 2_000 },
  startFen: START_FEN,
  setupPlies: 0,
  moves: [],
  clocks: { white: 60_000, black: 60_000, running: null },
  over: null,
  coach: { level: 'off', tone: 'encouraging', lang: 'en' },
  reviews: [],
  comments: [],
  revenge: null,
};

const started = engineGameReducer(initialEngineGame, {
  type: 'server',
  message: { type: 'game.started', game: snapshot },
  at: 0,
});

describe('engineGameReducer', () => {
  it('keeps the "Grows with me" level change until the next game', () => {
    const level = { rating: 650, wins: 3, losses: 1, streak: 0 };
    const ended = engineGameReducer(started, {
      type: 'server',
      message: { type: 'adaptive.level', previous: 600, level },
      at: 0,
    });
    expect(ended.adaptive).toEqual({ previous: 600, level });
    const next = engineGameReducer(ended, {
      type: 'server',
      message: { type: 'game.started', game: snapshot },
      at: 0,
    });
    expect(next.adaptive).toBeNull();
  });

  it('collects the badges earned after the game and clears them for the next', () => {
    const badge = (key: string) => ({ key, earnedAt: '2026-12-09T10:00:00.000Z' });
    let state = engineGameReducer(started, {
      type: 'server',
      message: { type: 'badges', badges: [badge('first-mate')] },
      at: 0,
    });
    state = engineGameReducer(state, {
      type: 'server',
      message: { type: 'badges', badges: [badge('clean-game')] },
      at: 0,
    });
    expect(state.badges).toEqual([badge('first-mate'), badge('clean-game')]);
    const next = engineGameReducer(state, {
      type: 'server',
      message: { type: 'game.started', game: snapshot },
      at: 0,
    });
    expect(next.badges).toEqual([]);
  });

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

  it('follows whether Stockfish stands in for Maia', () => {
    const resumed = engineGameReducer(initialEngineGame, {
      type: 'server',
      message: { type: 'game.started', game: { ...snapshot, standIn: true } },
      at: 0,
    });
    expect(resumed.standIn).toBe(true);
    const back = engineGameReducer(resumed, {
      type: 'server',
      message: { type: 'engine.move', uci: 'e2e4', clocks: null },
      at: 0,
    });
    expect(back.standIn).toBe(false);
    const down = engineGameReducer(back, {
      type: 'server',
      message: { type: 'engine.move', uci: 'e7e5', clocks: null, standIn: true },
      at: 0,
    });
    expect(down.standIn).toBe(true);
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

describe('beginner coach warnings', () => {
  const warning = {
    uci: 'd1g4',
    mate: null,
    hanging: [{ square: 'g4', piece: 'q' as const }],
    loss: 9,
  };
  const ticking = { white: 50_000, black: 55_000, running: 'white' as const };
  const before = { ...started, moves: ['e2e4', 'd7d5'], clocks: ticking, clocksAt: 1_000 };
  const warned = (message: ServerMessage) =>
    engineGameReducer(
      engineGameReducer(before, { type: 'move', uci: 'd1g4', at: 4_000, ask: true }),
      {
        type: 'server',
        message,
        at: 4_200,
      },
    );

  it('takes the held move off the board and restores the running clock', () => {
    const state = warned({ type: 'move.warning', warning });
    expect(state.moves).toEqual(['e2e4', 'd7d5']);
    expect(state.warning).toEqual(warning);
    expect(clockTime(state.clocks, state.clocksAt, 'white', 5_000)).toBe(46_000);
    expect(engineGameReducer(state, { type: 'warning.dismiss' }).warning).toBeNull();
    const anyway = engineGameReducer(state, { type: 'move', uci: 'd1g4', at: 6_000 });
    expect(anyway.moves.at(-1)).toBe('d1g4');
    expect(anyway.warning).toBeNull();
  });

  it('keeps a move the server took and ignores a warning about another move', () => {
    const acked = warned({ type: 'move.ack', uci: 'd1g4', clocks: ticking });
    expect(acked.asked).toBeNull();
    expect(acked.moves.at(-1)).toBe('d1g4');
    const other = warned({ type: 'move.warning', warning: { ...warning, uci: 'g1f3' } });
    expect(other.moves.at(-1)).toBe('d1g4');
    expect(other.warning).toBeNull();
  });
});

describe('the reason for a move', () => {
  const said = engineGameReducer(started, { type: 'reason', text: 'I attack the queen' });

  it('keeps it while the coach may hold the move back, until the server takes the move', () => {
    const asked = engineGameReducer(said, { type: 'move', uci: 'e2e4', at: 1, ask: true });
    expect(asked.reason).toBe('I attack the queen');
    const acked = engineGameReducer(asked, {
      type: 'server',
      message: { type: 'move.ack', uci: 'e2e4', clocks: null },
      at: 2,
    });
    expect(acked.reason).toBe('');
    expect(engineGameReducer(said, { type: 'move', uci: 'e2e4', at: 1 }).reason).toBe('');
  });

  it('survives a reconnect to the same game but not a new game', () => {
    const resumed = (gameId: string) =>
      engineGameReducer(said, {
        type: 'server',
        message: { type: 'game.started', game: { ...snapshot, gameId } },
        at: 3,
      }).reason;
    expect(resumed('g1')).toBe('I attack the queen');
    expect(resumed('g2')).toBe('');
  });
});

describe('guided questions', () => {
  const question: GuideQuestion = { kind: 'free', answer: ['g5'] };
  const atPly = (ply: number) =>
    engineGameReducer(
      { ...started, moves: ['e2e4', 'e7e5', 'g1f3', 'd8g5'] },
      { type: 'server', message: { type: 'guide.question', ply, question }, at: 0 },
    );

  it('keeps the question for the position on the board until the player moves', () => {
    expect(atPly(3).guide).toBeNull();
    const asked = atPly(4);
    expect(asked.guide).toEqual({ ply: 4, question, answered: null });
    const answered = engineGameReducer(asked, { type: 'guide.answer', correct: false });
    expect(answered.guide?.answered).toBe(false);
    expect(engineGameReducer(answered, { type: 'guide.answer', correct: true }).guide).toEqual(
      answered.guide,
    );
    expect(engineGameReducer(answered, { type: 'move', uci: 'f3g5', at: 0 }).guide).toBeNull();
  });
});

describe('blunder explanation', () => {
  const explain = { ply: 2, uci: 'd1g4', line: ['c8g4'], wins: 'q' as const };
  const explained = engineGameReducer(
    { ...started, moves: ['e2e4', 'd7d5', 'd1g4', 'e7e5'] },
    { type: 'server', message: { type: 'blunder.explain', explain }, at: 0 },
  );

  it('keeps the moves before the blunder through the takeback', () => {
    expect(explained.explain).toEqual({ ...explain, before: ['e2e4', 'd7d5'] });
    const undone = engineGameReducer(explained, {
      type: 'server',
      message: { type: 'takeback.done', moves: ['e2e4', 'd7d5'], clocks: null },
      at: 0,
    });
    expect(undone.explain).toEqual(explained.explain);
    expect(engineGameReducer(undone, { type: 'explain.done' }).explain).toBeNull();
    expect(engineGameReducer(undone, { type: 'move', uci: 'g1f3', at: 0 }).explain).toBeNull();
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

describe('playerMoveCount', () => {
  it("counts only the player's own moves after the setup", () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'];
    expect(playerMoveCount(snapshot, moves)).toBe(3);
    expect(playerMoveCount({ ...snapshot, color: 'black' }, moves)).toBe(2);
    expect(playerMoveCount({ ...snapshot, setupPlies: 2 }, moves)).toBe(2);
  });
});

describe('playedSpan', () => {
  it('starts after the setup moves, with the side to move there', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'];
    expect(playedSpan(snapshot, moves)).toEqual({ from: 0, plies: 5, first: 'white' });
    expect(playedSpan({ ...snapshot, setupPlies: 3 }, moves)).toEqual({
      from: 3,
      plies: 2,
      first: 'black',
    });
  });
});

describe('coach messages', () => {
  const review = {
    ply: 1,
    class: 'mistake' as const,
    winBefore: 55,
    winAfter: 40,
    accuracy: 50,
    best: 'e2e4',
    bestSan: 'e4',
    suggestions: [],
  };
  const server = (state: typeof started, message: Parameters<typeof engineGameReducer>[1]) =>
    engineGameReducer(state, message);

  it('tracks the chances handed to the player and forgets them after a takeback', () => {
    const chance = { ply: 2, move: 'd5', reply: 'exd5', theme: 'hangingPiece', taken: null };
    const server = (state: typeof started, message: Parameters<typeof engineGameReducer>[1]) =>
      engineGameReducer(state, message);
    let state = server(started, {
      type: 'server',
      at: 0,
      message: { type: 'opportunity.offered', opportunity: chance },
    });
    state = server(state, {
      type: 'server',
      at: 0,
      message: { type: 'opportunity.result', ply: 2, taken: true },
    });
    expect(state.opportunities).toEqual([{ ...chance, taken: true }]);
    state = server(state, {
      type: 'server',
      at: 0,
      message: { type: 'takeback.done', moves: ['e2e4', 'd7d5'], clocks: null },
    });
    expect(state.opportunities).toEqual([chance]);
    state = server(state, {
      type: 'server',
      at: 0,
      message: { type: 'takeback.done', moves: [], clocks: null },
    });
    expect(state.opportunities).toEqual([]);
  });

  it('keeps reviews, streams drafts and drops them after a takeback', () => {
    let state = server(started, { type: 'move', uci: 'd2d4', at: 0 });
    state = server(state, { type: 'server', message: { type: 'move.review', review }, at: 0 });
    state = server(state, {
      type: 'server',
      message: { type: 'coach.delta', id: 'ply-1', ply: 1, question: null, text: 'd4 is ' },
      at: 0,
    });
    state = server(state, {
      type: 'server',
      message: { type: 'coach.delta', id: 'ply-1', ply: 1, question: null, text: 'fine.' },
      at: 0,
    });
    expect(state.drafts['ply-1']?.text).toBe('d4 is fine.');
    state = server(state, {
      type: 'server',
      message: {
        type: 'coach.done',
        message: { id: 'ply-1', ply: 1, question: null, text: 'd4 is fine.', source: 'llm' },
      },
      at: 0,
    });
    expect(state.drafts).toEqual({});
    expect(state.reviews[1]?.class).toBe('mistake');
    expect(state.comments).toHaveLength(1);

    state = server(state, { type: 'ask', id: 'q1', question: 'Plan?' });
    state = server(state, {
      type: 'server',
      message: { type: 'takeback.done', moves: [], clocks: null },
      at: 0,
    });
    expect(state.reviews).toEqual({});
    expect(state.comments).toEqual([]);
    expect(Object.keys(state.drafts)).toEqual(['q1']);
  });
});

describe('revenge messages', () => {
  const target = {
    kind: 'mistake' as const,
    mistakeId: '6f1c0d52-8d3e-4c1e-9a77-2b8f6f3f5a10',
    playedAt: '2026-11-20T18:00:00.000Z',
    opponent: 'rival',
    color: 'white' as const,
    ply: 21,
    move: 'Nxe5',
    fen: START_FEN,
    best: 'Nf3',
    allowed: ['fork'],
    missed: [],
  };

  it('stops the clocks during a pause and resumes them on the move', () => {
    const run = (state: typeof started, message: ServerMessage, at = 0) =>
      engineGameReducer(state, { type: 'server', message, at });
    let state = run(started, {
      type: 'game.started',
      game: {
        ...snapshot,
        moves: ['e2e4', 'e7e5'],
        revenge: { target, pause: null, result: null, left: null },
      },
    });
    state = run(
      state,
      {
        type: 'revenge.pause',
        pause: { ply: 2, distance: 1.5 },
        clocks: { white: 50_000, black: 55_000, running: null },
      },
      1000,
    );
    expect(state.revenge?.pause).toEqual({ ply: 2, distance: 1.5 });
    expect(clockTime(state.clocks, state.clocksAt, 'white', 9000)).toBe(50_000);

    state = engineGameReducer(state, { type: 'move', uci: 'g1f3', at: 9000 });
    expect(state.revenge?.pause).toBeNull();
    expect(state.clocks).toMatchObject({ white: 52_000, running: 'black' });

    state = run(state, {
      type: 'revenge.result',
      result: { ply: 3, outcome: 'fixed', played: 'Nf3', fen: START_FEN },
    });
    state = run(state, { type: 'takeback.done', moves: ['e2e4', 'e7e5'], clocks: null });
    expect(state.revenge).toEqual({
      target,
      pause: null,
      result: { ply: 3, outcome: 'fixed', played: 'Nf3', fen: START_FEN },
      left: null,
    });
  });

  it('adds no increment to a move made in a pause before the clocks start', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    let state = engineGameReducer(started, {
      type: 'server',
      message: {
        type: 'game.started',
        game: {
          ...snapshot,
          moves,
          setupPlies: 4,
          revenge: { target, pause: { ply: 4, distance: 0 }, result: null, left: null },
        },
      },
      at: 0,
    });
    state = engineGameReducer(state, { type: 'move', uci: 'f1c4', at: 5000 });
    expect(state.clocks).toEqual({ white: 60_000, black: 60_000, running: null });
  });

  it('keeps where the game left the target until a takeback goes back before it', () => {
    const run = (state: typeof started, message: ServerMessage) =>
      engineGameReducer(state, { type: 'server', message, at: 0 });
    const moves = ['e2e4', 'c7c5', 'g1f3', 'd7d6'];
    let state = run(started, {
      type: 'game.started',
      game: { ...snapshot, moves, revenge: { target, pause: null, result: null, left: null } },
    });
    state = run(state, { type: 'revenge.left', ply: 4 });
    expect(state.revenge?.left).toBe(4);
    state = run(state, { type: 'takeback.done', moves, clocks: null });
    expect(state.revenge?.left).toBe(4);
    state = run(state, { type: 'takeback.done', moves: moves.slice(0, 2), clocks: null });
    expect(state.revenge?.left).toBeNull();
  });

  it('takes a target picked after the start', () => {
    const state = engineGameReducer(started, {
      type: 'server',
      message: { type: 'revenge.target', target },
      at: 0,
    });
    expect(state.revenge).toEqual({ target, pause: null, result: null, left: null });
  });
});
