import type { ServerMessage } from '@sparring/shared';
import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayEngine } from './engine.js';
import { PlaySession, type StartOptions } from './session.js';

function fakeEngine(script: string[] = [], evaluation = 0): PlayEngine {
  return {
    play: vi.fn(async (fen: string) => {
      const next = script.shift();
      if (next) return next;
      const move = new Chess(fen).moves({ verbose: true })[0];
      return move ? move.lan : null;
    }),
    evaluate: vi.fn(async () => evaluation),
  };
}

function setup(options: Partial<StartOptions> = {}, engine = fakeEngine()) {
  const session = PlaySession.create(
    { mode: 'normal', color: 'white', rating: 1500, timeControl: null, moves: [], ...options },
    { engine, random: () => 0.5 },
  );
  if (typeof session === 'string') throw new Error(session);
  const messages: ServerMessage[] = [];
  session.attach((m) => messages.push(m));
  const last = () => messages.at(-1);
  return { session, messages, last, engine };
}

async function engineThinks() {
  await vi.advanceTimersByTimeAsync(0);
  await vi.advanceTimersToNextTimerAsync();
}
const tenMinutes = { initialMs: 600_000, incrementMs: 0 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PlaySession', () => {
  it('answers a player move with an engine move', async () => {
    const { session, messages } = setup({}, fakeEngine(['e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    expect(messages).toEqual([{ type: 'move.ack', uci: 'e2e4', clocks: null }]);
    await engineThinks();
    expect(messages[1]).toEqual({ type: 'engine.move', uci: 'e7e5', clocks: null });
    expect(session.snapshot().moves).toEqual(['e2e4', 'e7e5']);
  });

  it('lets the engine open when the player has Black', async () => {
    const { last } = setup({ color: 'black' }, fakeEngine(['d2d4']));
    await engineThinks();
    expect(last()).toMatchObject({ type: 'engine.move', uci: 'd2d4' });
  });

  it('rejects illegal and out-of-turn moves', async () => {
    const { session, last } = setup();
    session.handle({ type: 'move', uci: 'e2e5' });
    expect(last()).toEqual({ type: 'error', code: 'invalid-move' });
    session.handle({ type: 'move', uci: 'e2e4' });
    session.handle({ type: 'move', uci: 'd2d4' });
    expect(last()).toEqual({ type: 'error', code: 'not-your-turn' });
  });

  it('refuses a position that is not playable', () => {
    const engine = fakeEngine();
    const create = (startFen: string) =>
      PlaySession.create(
        { mode: 'normal', color: 'white', rating: 1500, timeControl: null, moves: [], startFen },
        { engine },
      );
    expect(create('not a fen')).toBe('invalid-position');
    expect(create('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3')).toBe(
      'invalid-position',
    );
  });

  it('takes back the engine reply and the player move together', async () => {
    const { session, last } = setup({}, fakeEngine(['e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'takeback' });
    expect(last()).toEqual({ type: 'takeback.done', moves: [], clocks: null });
  });

  it('drops the engine search when the player takes back while it thinks', async () => {
    const { session, messages } = setup({}, fakeEngine(['e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    session.handle({ type: 'takeback' });
    await engineThinks();
    expect(messages.map((m) => m.type)).toEqual(['move.ack', 'takeback.done']);
    expect(session.snapshot().moves).toEqual([]);
  });

  it('never takes back the moves of the chosen opening', () => {
    const { session, last } = setup({ moves: ['e2e4', 'e7e5'] });
    session.handle({ type: 'takeback' });
    expect(last()).toEqual({ type: 'error', code: 'invalid-move' });
    expect(session.snapshot()).toMatchObject({ setupPlies: 2, moves: ['e2e4', 'e7e5'] });
  });

  it('ends the game on checkmate', () => {
    const { session, last } = setup({
      startFen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
    });
    session.handle({ type: 'move', uci: 'd1d8' });
    expect(last()).toEqual({
      type: 'game.over',
      over: { result: '1-0', reason: 'checkmate' },
      clocks: null,
    });
    session.handle({ type: 'resign' });
    expect(last()).toEqual({ type: 'error', code: 'game-over' });
  });

  it('records a resignation as a loss for the player', () => {
    const { session, last } = setup({ color: 'black' });
    session.handle({ type: 'resign' });
    expect(last()).toMatchObject({ over: { result: '1-0', reason: 'resign' } });
  });

  it('starts the clocks after both first moves and adds the increment', async () => {
    const { session, messages } = setup(
      { timeControl: { initialMs: 60_000, incrementMs: 2_000 } },
      fakeEngine(['e7e5', 'b8c6']),
    );
    await vi.advanceTimersByTimeAsync(3_000);
    session.handle({ type: 'move', uci: 'e2e4' });
    expect(messages[0]).toMatchObject({
      clocks: { white: 60_000, black: 60_000, running: null },
    });
    await engineThinks();
    expect(messages[1]).toMatchObject({
      type: 'engine.move',
      clocks: { white: 60_000, black: 60_000, running: 'white' },
    });
    await vi.advanceTimersByTimeAsync(4_000);
    session.handle({ type: 'move', uci: 'g1f3' });
    expect(messages[2]).toMatchObject({
      clocks: { white: 58_000, black: 60_000, running: 'black' },
    });
  });

  it('trusts the client clock only within the lag allowance', async () => {
    const { session, messages } = setup({ timeControl: tenMinutes }, fakeEngine(['e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    await vi.advanceTimersByTimeAsync(10_000);
    session.handle({ type: 'move', uci: 'g1f3', clockMs: 599_000 });
    expect(messages.at(-1)).toMatchObject({ clocks: { white: 591_000 } });
  });

  it('flags the player whose time runs out', async () => {
    const { session, last } = setup({ timeControl: tenMinutes }, fakeEngine(['e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(last()).toEqual({
      type: 'game.over',
      over: { result: '0-1', reason: 'timeout' },
      clocks: { white: 0, black: 600_000, running: null },
    });
  });

  it('draws on time when the engine cannot mate', async () => {
    const { session, last } = setup(
      { timeControl: tenMinutes, startFen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' },
      fakeEngine(['e8d7']),
    );
    session.handle({ type: 'move', uci: 'e2e3' });
    await engineThinks();
    await vi.advanceTimersByTimeAsync(600_000);
    expect(last()).toMatchObject({
      over: { result: '1/2-1/2', reason: 'timeout-vs-insufficient' },
    });
  });

  it('accepts a draw only when the engine is not better', async () => {
    const declined = setup({}, fakeEngine([], 80));
    declined.session.handle({ type: 'draw.offer' });
    await vi.advanceTimersByTimeAsync(0);
    expect(declined.last()).toEqual({ type: 'draw.declined' });

    const accepted = setup({}, fakeEngine([], 300));
    accepted.session.handle({ type: 'draw.offer' });
    await vi.advanceTimersByTimeAsync(0);
    expect(accepted.last()).toMatchObject({ over: { result: '1/2-1/2', reason: 'agreement' } });
  });

  it('resumes the engine search when a player reconnects after an engine failure', async () => {
    const engine = fakeEngine();
    vi.mocked(engine.play).mockRejectedValueOnce(new Error('crash'));
    vi.mocked(engine.play).mockRejectedValueOnce(new Error('crash'));
    const { session, last } = setup({ color: 'black' }, engine);
    await engineThinks();
    expect(last()).toEqual({ type: 'error', code: 'engine-unavailable' });
    session.attach(() => undefined);
    await engineThinks();
    expect(session.snapshot().moves).toHaveLength(1);
  });
});
