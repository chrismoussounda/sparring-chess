import { replay, START_FEN, type ServerMessage } from '@sparring/shared';
import { pickGuideQuestion } from '@sparring/tactics';
import { Chess } from 'chess.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlayEngine } from './engine.js';
import { Coach, CoachBudget, MemoryStore, type Opportunity } from '@sparring/coach';
import {
  PlaySession,
  type ImitateGoal,
  type RevengeGoal,
  type SessionDeps,
  type StartOptions,
} from './session.js';

function fakeEngine(script: string[] = [], evaluation = 0): PlayEngine {
  return {
    play: vi.fn(async (fen: string) => {
      const next = script.shift();
      if (next) return { uci: next };
      const move = new Chess(fen).moves({ verbose: true })[0];
      return move ? { uci: move.lan } : null;
    }),
    offer: vi.fn(async () => null),
    evaluate: vi.fn(async () => evaluation),
  };
}

function setup(
  options: Partial<StartOptions> = {},
  engine = fakeEngine(),
  random = () => 0.5,
  chances?: SessionDeps['chances'],
  chanceChoice?: SessionDeps['chanceChoice'],
) {
  const session = PlaySession.create(
    {
      mode: 'normal',
      color: 'white',
      rating: 1500,
      personality: 'human',
      timeControl: null,
      moves: [],
      ...options,
    },
    { engine, random, chances, chanceChoice },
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

const gift: Opportunity = {
  uci: 'd7d5',
  san: 'd5',
  reply: 'e4d5',
  replySan: 'exd5',
  line: ['exd5'],
  theme: 'hangingPiece',
  motifs: ['hangingPiece'],
  gain: 15,
  win: 65,
};

function giftEngine(evaluation = 0) {
  const engine = fakeEngine([], evaluation);
  engine.offer = vi.fn(async () => gift);
  return engine;
}

describe('PlaySession opportunities', () => {
  it('plays the gift and reports the chance', async () => {
    const { session, messages } = setup({ opportunity: 'hint' }, giftEngine(), () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(messages.slice(1)).toEqual([
      { type: 'engine.move', uci: 'd7d5', clocks: null },
      {
        type: 'opportunity.offered',
        opportunity: { ply: 2, move: 'd5', reply: 'exd5', theme: 'hangingPiece', taken: null },
      },
    ]);
  });

  it('marks the chance taken when the player finds the reply', async () => {
    const { session } = setup({ opportunity: 'on' }, giftEngine(), () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'e4d5' });
    await vi.advanceTimersByTimeAsync(0);
    expect(session.snapshot().opportunities).toEqual([
      { ply: 2, move: 'd5', reply: 'exd5', theme: 'hangingPiece', taken: true },
    ]);
  });

  it('marks the chance missed when the player lets the gain go', async () => {
    const { session, messages } = setup({ opportunity: 'on' }, giftEngine(0), () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'a2a3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toContainEqual({ type: 'opportunity.result', ply: 2, taken: false });
  });

  it('offers nothing when the mode is off or the dice say no', async () => {
    const off = giftEngine();
    setup({ color: 'black' }, off, () => 0);
    await engineThinks();
    const unlucky = giftEngine();
    setup({ color: 'black', opportunity: 'on' }, unlucky, () => 0.9);
    await engineThinks();
    expect(off.offer).not.toHaveBeenCalled();
    expect(unlucky.offer).not.toHaveBeenCalled();
  });

  it('offers nothing when the clock leaves too little time to search', async () => {
    const short = giftEngine();
    setup(
      { color: 'black', opportunity: 'on', timeControl: { initialMs: 10_000, incrementMs: 0 } },
      short,
      () => 0,
    );
    await engineThinks();
    const long = giftEngine();
    setup({ color: 'black', opportunity: 'on', timeControl: tenMinutes }, long, () => 0);
    await engineThinks();
    expect(short.offer).not.toHaveBeenCalled();
    expect(long.offer).toHaveBeenCalled();
  });

  it('measures the player only at an engine level from the usual start with no takeback', async () => {
    const play = async (options: Partial<StartOptions>, takeback: boolean) => {
      const ended = vi.fn();
      const session = PlaySession.create(
        {
          mode: 'normal',
          color: 'white',
          rating: 1500,
          personality: 'human',
          timeControl: null,
          moves: [],
          ...options,
        },
        { engine: fakeEngine(), random: () => 0.5, ended },
      );
      if (typeof session === 'string') throw new Error(session);
      session.attach(() => {});
      session.handle({ type: 'move', uci: 'e2e4' });
      await engineThinks();
      if (takeback) session.handle({ type: 'takeback' });
      session.handle({ type: 'resign' });
      return (ended.mock.calls[0]![0] as { measured: boolean }).measured;
    };
    expect(await play({}, false)).toBe(true);
    expect(await play({}, true)).toBe(false);
    expect(await play({ personality: 'full' }, false)).toBe(false);
    expect(
      await play({ startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' }, false),
    ).toBe(true);
    expect(await play({ startFen: '4k3/8/8/8/8/8/8/3QK3 w - - 0 1' }, false)).toBe(false);
    expect(await play({ moves: ['d2d4', 'd7d5'] }, false)).toBe(false);
  });

  it("keeps a known player's chances as they are offered, answered and taken back", async () => {
    const log = { offered: vi.fn(), answered: vi.fn(), truncate: vi.fn() };
    const { session } = setup(
      { opportunity: 'on' },
      giftEngine(),
      () => 0,
      () => log,
    );
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(log.offered).toHaveBeenCalledWith(
      2,
      'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      gift,
      'normal',
    );
    session.handle({ type: 'move', uci: 'e4d5' });
    await vi.advanceTimersByTimeAsync(0);
    expect(log.answered).toHaveBeenLastCalledWith(2, true, 'e4d5');
    session.handle({ type: 'takeback' });
    expect(log.truncate).toHaveBeenLastCalledWith(2);
    expect(log.answered).toHaveBeenLastCalledWith(2, null);
  });

  it('ignores the judgement of an answer that was taken back', async () => {
    const engine = giftEngine();
    let resolve: (cp: number) => void = () => {};
    engine.evaluate = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    const { session, messages } = setup({ opportunity: 'on' }, engine, () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'a2a3' });
    session.handle({ type: 'takeback' });
    resolve(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.some((m) => m.type === 'opportunity.result')).toBe(false);
    expect(session.snapshot().opportunities[0]?.taken).toBeNull();
  });

  it('searches the move with the time the chance search left', async () => {
    const engine = fakeEngine(['e7e5']);
    engine.offer = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 900));
      return null;
    });
    const blitz = { initialMs: 180_000, incrementMs: 0 };
    const { session } = setup({ opportunity: 'on', timeControl: blitz }, engine, () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await vi.advanceTimersByTimeAsync(1000);
    // A 1080 ms think budget less the 900 ms the chance search took.
    expect(vi.mocked(engine.play).mock.calls[0]![1].movetimeMs).toBe(180);
  });

  it("asks for chances fitted to the player's record", async () => {
    const engine = giftEngine();
    const choice = { themeWeights: { fork: 3 }, findTarget: 0.5 };
    const { session } = setup({ opportunity: 'on' }, engine, () => 0, undefined, choice);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(engine.offer).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ choice }),
    );
  });

  it('forgets a chance that a takeback removes', async () => {
    const { session } = setup({ opportunity: 'on' }, giftEngine(), () => 0);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'takeback' });
    expect(session.snapshot().opportunities).toEqual([]);
  });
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

  it('tells the player while Stockfish stands in for Maia', async () => {
    const engine = fakeEngine();
    vi.mocked(engine.play)
      .mockResolvedValueOnce({ uci: 'e7e5', standIn: true })
      .mockResolvedValueOnce({ uci: 'g8f6' });
    const { session, last } = setup({}, engine);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(last()).toEqual({ type: 'engine.move', uci: 'e7e5', clocks: null, standIn: true });
    expect(session.snapshot().standIn).toBe(true);
    session.handle({ type: 'move', uci: 'g1f3' });
    await engineThinks();
    expect(last()).toEqual({ type: 'engine.move', uci: 'g8f6', clocks: null });
    expect(session.snapshot().standIn).toBeUndefined();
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
        {
          mode: 'normal',
          color: 'white',
          rating: 1500,
          personality: 'limited',
          timeControl: null,
          moves: [],
          startFen,
        },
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

  it('tells whether a device was connected when the clock ran out', async () => {
    const attended = async (detach: boolean) => {
      const ended = vi.fn();
      const session = PlaySession.create(
        {
          mode: 'normal',
          color: 'white',
          rating: 1500,
          personality: 'human',
          timeControl: tenMinutes,
          moves: [],
        },
        { engine: fakeEngine(['e7e5']), random: () => 0.5, ended },
      );
      if (typeof session === 'string') throw new Error(session);
      session.attach(() => {});
      session.handle({ type: 'move', uci: 'e2e4' });
      await engineThinks();
      if (detach) session.detach();
      await vi.advanceTimersByTimeAsync(600_000);
      return ended.mock.calls[0]?.[0].attended;
    };
    expect(await attended(false)).toBe(true);
    expect(await attended(true)).toBe(false);
  });

  it('keeps news for a device that comes back', () => {
    const { session, messages } = setup();
    session.detach();
    session.notify({ type: 'error', code: 'busy' });
    expect(messages).not.toContainEqual({ type: 'error', code: 'busy' });
    session.attach((m) => messages.push(m));
    expect(messages).toContainEqual({ type: 'error', code: 'busy' });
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

  it('keeps the engine quick in the opening after a preset line', async () => {
    const ruyLopez = [
      'e2e4',
      'e7e5',
      'g1f3',
      'b8c6',
      'f1b5',
      'a7a6',
      'b5a4',
      'g8f6',
      'e1g1',
      'f8e7',
      'f1e1',
    ];
    const { engine } = setup({ moves: ruyLopez });
    await engineThinks();
    expect(engine.play).toHaveBeenCalledWith(expect.any(String), {
      elo: 1500,
      movetimeMs: 525,
      personality: 'human',
      timeControl: null,
      startFen: expect.any(String),
      moves: ruyLopez,
    });
  });

  it('takes back the increments earned by the undone moves', async () => {
    const { session, last } = setup(
      { timeControl: { initialMs: 60_000, incrementMs: 10_000 } },
      fakeEngine(['e7e5', 'b8c6']),
    );
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    await vi.advanceTimersByTimeAsync(4_000);
    session.handle({ type: 'move', uci: 'g1f3' });
    await engineThinks();
    session.handle({ type: 'takeback' });
    const done = last();
    if (done?.type !== 'takeback.done' || !done.clocks) throw new Error(done?.type);
    expect(done.clocks.white).toBe(56_000);
    expect(done.clocks.black).toBeLessThanOrEqual(60_000);
  });

  it('hands the whole game to the end callback, with the clock after each move', async () => {
    const ended = vi.fn<NonNullable<SessionDeps['ended']>>();
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1400,
        personality: 'human',
        timeControl: { initialMs: 60_000, incrementMs: 1_000 },
        moves: ['d2d4', 'd7d5'],
        coach: { level: 'mistakes', tone: 'neutral', lang: 'en' },
      },
      {
        engine: fakeEngine(['e7e6', 'g8f6', 'b8c6', 'f8e7']),
        ended,
        coach: {
          service: new Coach({
            model: null,
            budget: new CoachBudget(new MemoryStore(), { messagesPerPlayer: 9, tokensPerDay: 9 }),
            cache: new MemoryStore(),
            models: { fast: 'fast', deep: 'deep' },
          }),
          engine: {
            lines: async (fen) => [
              { moves: [new Chess(fen).moves({ verbose: true })[0]!.lan], score: { cp: 0 } },
            ],
          },
          subject: 'test',
        },
      },
    );
    if (typeof session === 'string') throw new Error(session);
    session.attach(() => {});
    session.handle({ type: 'move', uci: 'c2c4', reason: 'Space' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1f3' });
    await engineThinks();
    await vi.advanceTimersByTimeAsync(3_000);
    session.handle({ type: 'move', uci: 'b1c3', reason: 'Undone' });
    await engineThinks();
    session.handle({ type: 'takeback' });
    session.handle({ type: 'move', uci: 'c1g5', reason: 'Pin' });
    await engineThinks();
    session.handle({ type: 'resign' });

    expect(ended).toHaveBeenCalledOnce();
    const game = ended.mock.calls[0]![0];
    expect(game).toMatchObject({
      sessionId: session.id,
      over: { result: '0-1', reason: 'resign' },
      color: 'white',
      plies: 6,
      rating: 1400,
      timeControl: { initialMs: 60_000, incrementMs: 1_000 },
      moves: ['c2c4', 'e7e6', 'g1f3', 'g8f6', 'c1g5', 'f8e7'],
      startedAt: expect.any(Date),
    });
    expect(game.startFen).toBe(replay(START_FEN, ['d2d4', 'd7d5']).chess.fen());
    expect(game.clocksMs).toHaveLength(6);
    expect(game.clocksMs.slice(0, 2)).toEqual([60_000, 60_000]);
    expect(game.clocksMs[2]).toBe(61_000);
    // The three seconds spent on the undone Nc3 stay spent; its increment goes back.
    expect(game.clocksMs[4]).toBe(59_000);
    const reasons = await game.reasons;
    expect(reasons.map((r) => [r.ply, r.text, r.verdict.class])).toEqual([
      [1, 'Space', expect.any(String)],
      [5, 'Pin', expect.any(String)],
    ]);
  });

  it('retries once when the engine returns no move, then reports it', async () => {
    const retried = fakeEngine();
    vi.mocked(retried.play).mockResolvedValueOnce(null);
    const recovered = setup({ color: 'black' }, retried);
    await engineThinks();
    expect(recovered.session.snapshot().moves).toHaveLength(1);

    const broken = fakeEngine();
    vi.mocked(broken.play).mockResolvedValue(null);
    const stalled = setup({ color: 'black' }, broken);
    await engineThinks();
    expect(stalled.last()).toEqual({ type: 'error', code: 'engine-unavailable' });
    vi.mocked(broken.play).mockReset();
    vi.mocked(broken.play).mockResolvedValue({ uci: 'e2e4' });
    stalled.session.attach(() => undefined);
    await engineThinks();
    expect(stalled.session.snapshot().moves).toEqual(['e2e4']);
  });
});

describe('PlaySession revenge', () => {
  const afterE4E5 = new Chess();
  afterE4E5.move('e4');
  afterE4E5.move('e5');

  function revengeGame(
    engine = fakeEngine(['e7e5']),
    past: Pick<RevengeGoal, 'line'> & { fen: string; ply: number } = {
      line: ['e2e4', 'e7e5'],
      fen: afterE4E5.fen(),
      ply: 3,
    },
  ) {
    const record = vi.fn();
    const goal: RevengeGoal = {
      target: {
        kind: 'mistake',
        mistakeId: 'm1',
        playedAt: '2026-11-20T18:00:00.000Z',
        opponent: 'rival',
        color: 'white',
        ply: past.ply,
        move: 'Nh3',
        fen: past.fen,
        best: 'Nf3',
        allowed: [],
        missed: [],
      },
      played: 'g1h3',
      drop: 12,
      line: past.line,
      record,
    };
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'black',
        rating: 1500,
        personality: 'human',
        timeControl: tenMinutes,
        moves: [],
      },
      { engine, random: () => 0.5, revenge: goal },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    return { session, messages, record, engine };
  }

  it("plays the past game's colour and pauses with the clock stopped", async () => {
    const { session, messages, engine } = revengeGame();
    expect(session.color).toBe('white');
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(vi.mocked(engine.play).mock.calls[0]![1].steer?.line).toEqual(['e2e4', 'e7e5']);
    const pause = messages.find((m) => m.type === 'revenge.pause');
    expect(pause).toMatchObject({ pause: { ply: 2, distance: 0 }, clocks: { running: null } });

    await vi.advanceTimersByTimeAsync(30_000);
    expect(session.snapshot().clocks).toMatchObject({ white: 600_000, running: null });
    expect(session.snapshot().revenge?.pause).toEqual({ ply: 2, distance: 0 });
  });

  it('pauses again when a takeback replays into the target', async () => {
    const { session, messages } = revengeGame(fakeEngine(['e7e5', 'e7e5']));
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(session.snapshot().revenge?.pause).toEqual({ ply: 2, distance: 0 });
    session.handle({ type: 'takeback' });
    expect(session.snapshot().revenge?.pause).toBeNull();
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(messages.filter((m) => m.type === 'revenge.pause')).toHaveLength(2);
    expect(session.snapshot().revenge?.pause).toEqual({ ply: 2, distance: 0 });
  });

  it('counts the same move as the past mistake as repeated, once', async () => {
    const { session, messages, record } = revengeGame();
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1h3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toContainEqual({
      type: 'revenge.result',
      result: { ply: 3, outcome: 'repeated', played: 'Nh3', fen: afterE4E5.fen() },
    });
    expect(record).toHaveBeenCalledOnce();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: 'repeated', ply: 3, played: 'g1h3' }),
    );
    expect(session.snapshot().clocks).toMatchObject({ running: 'black' });
  });

  it('counts a move that keeps the balance as fixed', async () => {
    const { session, messages, record } = revengeGame();
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.find((m) => m.type === 'revenge.result')).toMatchObject({
      result: { outcome: 'fixed', played: 'Nf3' },
    });
    expect(record).toHaveBeenCalledOnce();
  });

  it('marks a fix found with the thinking routine as helped', async () => {
    const { session, messages, record } = revengeGame();
    session.handle({ type: 'revenge.help' });
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'revenge.help' });
    session.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.find((m) => m.type === 'revenge.result')).toMatchObject({
      result: { outcome: 'fixed', helped: true },
    });
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ helped: true }));
  });

  it('ignores help asked outside a pause', async () => {
    const { session, record } = revengeGame();
    session.handle({ type: 'revenge.help' });
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ helped: false }));
  });

  it("waits for the mistake's own position while the game follows the past line", async () => {
    const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const { session, messages } = revengeGame(fakeEngine(['e7e5', 'b8c6']), {
      line,
      fen: replay(START_FEN, line).chess.fen(),
      ply: 5,
    });
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    expect(messages.some((m) => m.type === 'revenge.pause')).toBe(false);
    session.handle({ type: 'move', uci: 'g1f3' });
    await engineThinks();
    expect(session.snapshot().revenge?.pause).toEqual({ ply: 4, distance: 0 });
  });

  it("does not charge a slow trap check to the engine's clock", async () => {
    const line = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
    const engine = fakeEngine(['e7e5', 'b8c6']);
    vi.mocked(engine.evaluate).mockImplementation(
      () => new Promise((resolve) => setTimeout(() => resolve(0), 20_000)),
    );
    const { session } = revengeGame(engine, {
      line,
      fen: replay(START_FEN, line).chess.fen(),
      ply: 5,
    });
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(25_000);
    const { revenge, clocks } = session.snapshot();
    expect(revenge?.pause).toEqual({ ply: 4, distance: 0 });
    expect(clocks).toMatchObject({ running: null });
    expect(clocks!.black).toBeGreaterThan(600_000 - 10_000);
  });

  // After 1.d4 e5 the old Nh3 is legal and the pawns differ by two pushes: distance 4.
  const nearTarget = replay(START_FEN, ['d2d4', 'e7e5', 'g1h3']).chess.fen().split(' ')[0]!;

  it('pauses off the line where the old move still costs about as much', async () => {
    const engine = fakeEngine(['e7e5']);
    vi.mocked(engine.evaluate).mockImplementation(async (fen) =>
      fen.startsWith(nearTarget) ? 300 : 0,
    );
    const { session, messages, record } = revengeGame(engine);
    session.handle({ type: 'move', uci: 'd2d4' });
    await engineThinks();
    expect(session.snapshot().revenge?.pause).toEqual({ ply: 2, distance: 4 });
    session.handle({ type: 'move', uci: 'g1h3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.find((m) => m.type === 'revenge.result')).toMatchObject({
      result: { outcome: 'repeated', played: 'Nh3' },
    });
    expect(record).toHaveBeenCalledOnce();
  });

  it('says once when the game has left the target, until a takeback brings it back', async () => {
    const engine = fakeEngine();
    vi.mocked(engine.play).mockImplementation(async (fen) => ({
      uci: new Chess(fen).moves({ verbose: true }).find((m) => m.piece === 'n')!.lan,
      steer: 'off',
    }));
    const { session, messages } = revengeGame(engine);
    session.handle({ type: 'move', uci: 'd2d4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'c2c4' });
    await engineThinks();
    expect(messages.filter((m) => m.type === 'revenge.left')).toEqual([
      { type: 'revenge.left', ply: 2 },
    ]);
    expect(session.snapshot().revenge?.left).toBe(2);
    session.handle({ type: 'takeback' });
    expect(session.snapshot().revenge?.left).toBe(2);
    session.handle({ type: 'takeback' });
    expect(session.snapshot().revenge?.left).toBeNull();
  });

  it('offers no jump once the player answered at the target without a verdict', async () => {
    const engine = fakeEngine(['e7e5']);
    const target = afterE4E5.fen().split(' ')[0]!;
    // 87 cp for Black after the answer costs White about 8 points: neither fixed nor repeated.
    vi.mocked(engine.evaluate).mockImplementation(async (fen) => (fen.startsWith(target) ? 0 : 87));
    const { session, messages } = revengeGame(engine);
    session.handle({ type: 'move', uci: 'e2e4' });
    await engineThinks();
    vi.mocked(engine.play).mockImplementation(async (fen) => ({
      uci: new Chess(fen).moves({ verbose: true }).find((m) => m.piece === 'n')!.lan,
      steer: 'off',
    }));
    session.handle({ type: 'move', uci: 'd2d4' });
    await engineThinks();
    expect(session.snapshot().moves).toHaveLength(4);
    expect(messages.some((m) => m.type === 'revenge.result' || m.type === 'revenge.left')).toBe(
      false,
    );
    session.handle({ type: 'takeback' });
    session.handle({ type: 'move', uci: 'c2c4' });
    await engineThinks();
    expect(messages.filter((m) => m.type === 'revenge.left')).toEqual([]);
  });

  it('plays on where the old move would no longer be a mistake', async () => {
    const { session, messages, record } = revengeGame();
    session.handle({ type: 'move', uci: 'd2d4' });
    await engineThinks();
    session.handle({ type: 'move', uci: 'g1h3' });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.some((m) => m.type === 'revenge.pause' || m.type === 'revenge.result')).toBe(
      false,
    );
    expect(record).not.toHaveBeenCalled();
  });
});

describe('PlaySession imitate', () => {
  const goal = (clock: ImitateGoal['style']['clock']): ImitateGoal => ({
    view: { source: 'lichess', username: 'maia1', displayName: 'maia1' },
    style: { aggression: 0.2, tradeTendency: 0.5, clock },
    rating: 1650,
    tree: vi.fn(async () => []),
  });
  const clock = {
    games: 40,
    phaseShare: { opening: 0.2, middlegame: 0.6, endgame: 0.2 },
    moveShare: { opening: 0.002, middlegame: 0.03, endgame: 0.02 },
    timeTrouble: 0.1,
  };
  const start = (imitate: ImitateGoal) => {
    const engine = fakeEngine();
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'black',
        rating: 1500,
        personality: 'human',
        timeControl: tenMinutes,
        moves: [],
      },
      { engine, random: () => 0.5, imitate },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    return { session, messages, engine };
  };

  it('plays with their style and rating and shows who it imitates', async () => {
    const imitate = goal(null);
    const { session, engine } = start(imitate);
    await vi.advanceTimersByTimeAsync(0);
    const request = vi.mocked(engine.play).mock.calls[0]![1];
    expect(request.imitate).toMatchObject({ style: imitate.style, rating: 1650 });
    await request.imitate!.tree('key');
    expect(imitate.tree).toHaveBeenCalledWith('white', 'key');
    expect(session.snapshot().imitate).toEqual(imitate.view);
  });

  it('thinks as long as they usually do in the phase', async () => {
    const { messages } = start(goal(clock));
    await vi.advanceTimersByTimeAsync(1_100);
    expect(messages.some((m) => m.type === 'engine.move')).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(messages.some((m) => m.type === 'engine.move')).toBe(true);
  });

  it('thinks like the engine without their clock habits', async () => {
    const { messages } = start(goal(null));
    await vi.advanceTimersByTimeAsync(1_900);
    expect(messages.some((m) => m.type === 'engine.move')).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(messages.some((m) => m.type === 'engine.move')).toBe(true);
  });
});

describe('PlaySession blunder warnings', () => {
  // After 1.e4 d5, Qg4 leaves the queen to the c8 bishop; after 1.f3 e5, g4 allows Qh4 mate.
  function warned(moves: string[], deps: Partial<SessionDeps> = {}) {
    const engine = fakeEngine(['e7e5']);
    vi.mocked(engine.evaluate).mockImplementation(async (fen) =>
      fen.split(' ')[1] === 'b' ? 900 : 0,
    );
    const ended = vi.fn();
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1500,
        personality: 'human',
        timeControl: null,
        moves,
      },
      { engine, ended, coachSupport: 3, ...deps },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    return { session, messages, engine, ended };
  }

  it('holds back a move that loses the queen until the player sends it again', async () => {
    const { session, messages, ended } = warned(['e2e4', 'd7d5']);
    session.handle({ type: 'move', uci: 'd1g4', ask: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toEqual([
      {
        type: 'move.warning',
        warning: { uci: 'd1g4', mate: null, hanging: [{ square: 'g4', piece: 'q' }], loss: 9 },
      },
    ]);
    expect(session.snapshot().moves).toEqual(['e2e4', 'd7d5']);

    session.handle({ type: 'move', uci: 'd1g4' });
    expect(messages.at(-1)).toMatchObject({ type: 'move.ack', uci: 'd1g4' });
    session.handle({ type: 'resign' });
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ warnings: 1 }));
  });

  it('warns about a mate in one without asking the engine', async () => {
    const { session, messages, engine } = warned(['f2f3', 'e7e5']);
    session.handle({ type: 'move', uci: 'g2g4', ask: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toEqual([
      { type: 'move.warning', warning: expect.objectContaining({ uci: 'g2g4', mate: 'Qh4#' }) },
    ]);
    expect(engine.evaluate).not.toHaveBeenCalled();
  });

  it('plays the move when the engine finds it does not lose', async () => {
    const { session, messages, engine, ended } = warned(['e2e4', 'd7d5']);
    vi.mocked(engine.evaluate).mockResolvedValue(0);
    session.handle({ type: 'move', uci: 'd1g4', ask: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toEqual([{ type: 'move.ack', uci: 'd1g4', clocks: null }]);
    session.handle({ type: 'resign' });
    expect(ended).toHaveBeenCalledWith(expect.objectContaining({ warnings: 0 }));
  });

  it('keeps the reason of a flagged move the engine lets through', async () => {
    const engine = fakeEngine(['e7e5']);
    vi.mocked(engine.evaluate).mockResolvedValue(0);
    const ended = vi.fn();
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1500,
        personality: 'human',
        timeControl: null,
        moves: ['e2e4', 'd7d5'],
        coach: { level: 'mistakes', tone: 'neutral', lang: 'en' },
      },
      {
        engine,
        ended,
        coachSupport: 3,
        coach: {
          service: new Coach({
            model: null,
            budget: new CoachBudget(new MemoryStore(), { messagesPerPlayer: 9, tokensPerDay: 9 }),
            cache: new MemoryStore(),
            models: { fast: 'fast', deep: 'deep' },
          }),
          engine: {
            lines: async (fen) => [
              { moves: [new Chess(fen).moves({ verbose: true })[0]!.lan], score: { cp: 0 } },
            ],
          },
          subject: 'test',
        },
      },
    );
    if (typeof session === 'string') throw new Error(session);
    session.attach(() => {});
    session.handle({ type: 'move', uci: 'd1g4', ask: true, reason: 'Attack c8' });
    await vi.advanceTimersByTimeAsync(0);
    session.handle({ type: 'resign' });
    const reasons = await ended.mock.calls[0]![0].reasons;
    expect(reasons.map((r: { text: string }) => r.text)).toEqual(['Attack c8']);
  });

  it('plays at once without the ask, without support, or on a safe move', async () => {
    for (const [uci, ask, coachSupport] of [
      ['d1g4', false, 3],
      ['d1g4', true, 0],
      ['e4d5', true, 3],
    ] as const) {
      const { session, messages } = warned(['e2e4', 'd7d5'], { coachSupport });
      session.handle({ type: 'move', uci, ask });
      expect(messages[0]).toEqual({ type: 'move.ack', uci, clocks: null });
    }
  });

  it('drops the warning when the game ended while the engine checked', async () => {
    const { session, messages, engine } = warned(['e2e4', 'd7d5']);
    const answers: ((cp: number) => void)[] = [];
    vi.mocked(engine.evaluate).mockImplementation(() => new Promise((r) => answers.push(r)));
    session.handle({ type: 'move', uci: 'd1g4', ask: true });
    session.handle({ type: 'resign' });
    for (const answer of answers) answer(900);
    await vi.advanceTimersByTimeAsync(0);
    expect(messages.map((m) => m.type)).toEqual(['game.over']);
  });
});

describe('PlaySession guided questions', () => {
  // After 1.e4 e5 2.Nf3 Qg5 the queen stands free on g5.
  const QG5 = 'rnb1kbnr/pppp1ppp/8/4p1q1/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

  // The first draws are the engine's think time and the question rate; the rest pick the question.
  const draws = (rate: number) => {
    let n = 0;
    return () => (n++ < 2 ? rate : 0.5);
  };

  function guided(deps: Partial<SessionDeps> = {}, guide = true, random = draws(0.1)) {
    const answered = vi.fn();
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1500,
        personality: 'human',
        timeControl: null,
        moves: ['e2e4', 'e7e5'],
        coach: { level: 'off', tone: 'encouraging', lang: 'en', guide },
      },
      {
        engine: fakeEngine(['d8g5']),
        random,
        coachSupport: 3,
        guide: { skip: [], answered },
        ...deps,
      },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    return { session, messages, answered };
  }

  async function reply(session: PlaySession) {
    session.handle({ type: 'move', uci: 'g1f3' });
    await vi.advanceTimersByTimeAsync(10_000);
  }

  it('asks a question after the engine moves and records the answer once', async () => {
    const { session, messages, answered } = guided();
    await reply(session);
    const question = pickGuideQuestion(QG5, [], () => 0.5);
    expect(question).not.toBeNull();
    expect(messages.at(-1)).toEqual({ type: 'guide.question', ply: 4, question });

    session.handle({ type: 'guide.answer', ply: 3, kind: question!.kind, correct: true });
    session.handle({ type: 'guide.answer', ply: 4, kind: question!.kind, correct: false });
    session.handle({ type: 'guide.answer', ply: 4, kind: question!.kind, correct: true });
    expect(answered.mock.calls).toEqual([[question!.kind, false]]);
  });

  it('leaves out the kinds the player has down', async () => {
    const kind = pickGuideQuestion(QG5, [], () => 0.5)!.kind;
    const { session, messages } = guided({ guide: { skip: [kind], answered: vi.fn() } });
    await reply(session);
    const question = messages.find((m) => m.type === 'guide.question');
    expect(question && question.type === 'guide.question' && question.question.kind).not.toBe(kind);
  });

  it('asks nothing when the switch is off, without support or now and then', async () => {
    for (const [guide, coachSupport, random] of [
      [false, 3, 0.1],
      [true, 0, 0.1],
      [true, 3, 0.9],
    ] as const) {
      const { session, messages } = guided({ coachSupport }, guide, draws(random));
      await reply(session);
      expect(messages.some((m) => m.type === 'engine.move')).toBe(true);
      expect(messages.some((m) => m.type === 'guide.question')).toBe(false);
    }
  });
});

describe('explained takeback', () => {
  // After 1.e4 d5 2.Qg4 e5, taking back Qg4 shows the c8 bishop taking the queen.
  async function blundered(coachSupport: 0 | 3, score = { cp: 900 }) {
    const engine = fakeEngine(['e7e5']);
    vi.mocked(engine.evaluate).mockResolvedValue(0);
    engine.line = vi.fn(async () => ({ score, pv: ['c8g4', 'g1f3'] }));
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1500,
        personality: 'human',
        timeControl: null,
        moves: ['e2e4', 'd7d5'],
      },
      { engine, coachSupport },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    session.handle({ type: 'move', uci: 'd1g4' });
    await engineThinks();
    messages.length = 0;
    session.handle({ type: 'takeback' });
    await vi.advanceTimersByTimeAsync(0);
    return { messages, engine };
  }

  it('explains a blunder before undoing it', async () => {
    const { messages } = await blundered(3);
    expect(messages).toEqual([
      {
        type: 'blunder.explain',
        explain: { ply: 2, uci: 'd1g4', line: ['c8g4'], wins: 'q' },
      },
      { type: 'takeback.done', moves: ['e2e4', 'd7d5'], clocks: null },
    ]);
  });

  it('undoes nothing when the player moved again while the engine looked', async () => {
    const engine = fakeEngine(['e7e5', 'b8c6']);
    vi.mocked(engine.evaluate).mockResolvedValue(0);
    let answer: (line: { score: { cp: number }; pv: string[] }) => void = () => {};
    engine.line = vi.fn(
      () => new Promise<{ score: { cp: number }; pv: string[] }>((r) => (answer = r)),
    );
    const session = PlaySession.create(
      {
        mode: 'normal',
        color: 'white',
        rating: 1500,
        personality: 'human',
        timeControl: null,
        moves: ['e2e4', 'd7d5'],
      },
      { engine, coachSupport: 3 },
    );
    if (typeof session === 'string') throw new Error(session);
    const messages: ServerMessage[] = [];
    session.attach((m) => messages.push(m));
    session.handle({ type: 'move', uci: 'd1g4' });
    await engineThinks();
    session.handle({ type: 'takeback' });
    session.handle({ type: 'move', uci: 'g1f3' });
    await engineThinks();
    messages.length = 0;
    answer({ score: { cp: 900 }, pv: ['c8g4', 'g1f3'] });
    await vi.advanceTimersByTimeAsync(0);
    expect(messages).toEqual([{ type: 'error', code: 'invalid-move' }]);
    expect(session.snapshot().moves).toEqual(['e2e4', 'd7d5', 'd1g4', 'e7e5', 'g1f3', 'b8c6']);
  });

  it('undoes a move that did not lose at once', async () => {
    const { messages } = await blundered(3, { cp: 0 });
    expect(messages.map((m) => m.type)).toEqual(['takeback.done']);
  });

  it('asks the engine nothing once the coach no longer supports the player', async () => {
    const { messages, engine } = await blundered(0);
    expect(messages.map((m) => m.type)).toEqual(['takeback.done']);
    expect(engine.line).not.toHaveBeenCalled();
  });
});
