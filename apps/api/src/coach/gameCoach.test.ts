import {
  Coach,
  CoachBudget,
  MemoryStore,
  type EngineLine,
  type HumanModel,
  type HumanPosition,
} from '@sparring/coach';
import type { CoachSettings, ServerMessage } from '@sparring/shared';
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { GameCoach, type LineEngine } from './gameCoach.js';

/** Scripted lines by position; any other position gets its first legal move at 0.00. */
function fakeEngine(script: Record<string, EngineLine[]> = {}): LineEngine {
  return {
    lines: async (fen) => {
      const key = fen.split(' ').slice(0, 4).join(' ');
      const scripted = script[key];
      if (scripted) return scripted;
      const move = new Chess(fen).moves({ verbose: true })[0];
      return move ? [{ moves: [move.lan], score: { cp: 0 } }] : [];
    },
  };
}

const coachService = () => {
  const store = new MemoryStore();
  return new Coach({
    model: null,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 1000 }),
    cache: store,
    models: { fast: 'fast', deep: 'deep' },
  });
};

function setup(
  level: CoachSettings['level'],
  script?: Record<string, EngineLine[]>,
  human?: HumanModel,
) {
  const messages: ServerMessage[] = [];
  const coach = new GameCoach(
    { level, tone: 'neutral', lang: 'en' },
    {
      engine: fakeEngine(script),
      coach: coachService(),
      subject: 'test',
      rating: 1200,
      send: (m) => messages.push(m),
      ...(human && { human: { model: human, rating: 1500 } }),
    },
  );
  return { coach, messages };
}

const knight = '4k3/8/3p4/8/8/5N2/8/4K3 w - - 0 1';
const blunderScript = {
  '4k3/8/3p4/8/8/5N2/8/4K3 w - -': [{ moves: ['f3d4'], score: { cp: 300 } }],
  '4k3/8/3p4/4N3/8/8/8/4K3 b - -': [{ moves: ['d6e5'], score: { cp: 0 } }],
};

describe('GameCoach', () => {
  it('reviews a player move and explains a blunder', async () => {
    const { coach, messages } = setup('mistakes', blunderScript);
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3e5',
      ply: 1,
      byPlayer: true,
    });
    await coach.idle();
    expect(messages[0]).toMatchObject({
      type: 'move.review',
      review: { ply: 1, class: 'blunder', best: 'f3d4', bestSan: 'Nd4' },
    });
    expect(messages[1]).toMatchObject({
      type: 'coach.done',
      message: { id: 'ply-1', ply: 1, source: 'template' },
    });
    expect(coach.snapshot().reviews).toHaveLength(1);
    expect(coach.snapshot().comments).toHaveLength(1);
  });

  it('lists the human best move with the Maia probabilities a little above the level', async () => {
    const asked: HumanPosition[] = [];
    const script = {
      '4k3/8/3p4/8/8/5N2/8/4K3 w - -': [
        { moves: ['f3d4'], score: { cp: 300 } },
        { moves: ['e1d2'], score: { cp: 290 } },
      ],
    };
    const { coach, messages } = setup('mistakes', script, async (positions) => {
      asked.push(...positions);
      return [{ f3d4: 0.005, e1d2: 0.5 }];
    });
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3d4',
      ply: 1,
      byPlayer: true,
    });
    await coach.idle();
    expect(asked).toEqual([{ fen: knight, moves: [], eloSelf: 1600, eloOppo: 1500 }]);
    expect(messages[0]).toMatchObject({
      type: 'move.review',
      review: {
        suggestions: [
          { san: 'Kd2', kind: 'principle', difficulty: 'easy' },
          { san: 'Nd4', kind: 'engine-only', difficulty: 'advanced' },
        ],
      },
    });
  });

  it('reviews without the human model when it fails', async () => {
    const { coach, messages } = setup('mistakes', blunderScript, async () => {
      throw new Error('down');
    });
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3d4',
      ply: 1,
      byPlayer: true,
    });
    await coach.idle();
    expect(messages[0]).toMatchObject({ type: 'move.review', review: { class: 'best' } });
  });

  it('only reviews good moves when coaching mistakes', async () => {
    const { coach, messages } = setup('mistakes');
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3d4',
      ply: 1,
      byPlayer: true,
    });
    await coach.idle();
    expect(messages.map((m) => m.type)).toEqual(['move.review']);
  });

  it('stays silent when off, and explains the opponent when thinking aloud', async () => {
    const off = setup('off');
    off.coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3e5',
      ply: 1,
      byPlayer: true,
    });
    await off.coach.idle();
    expect(off.messages).toEqual([]);

    const aloud = setup('think-aloud');
    const fen = '4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1';
    aloud.coach.moved({
      fenBefore: fen,
      startFen: fen,
      history: [],
      uci: 'd6e5',
      ply: 2,
      byPlayer: false,
    });
    await aloud.coach.idle();
    expect(aloud.messages).toEqual([
      {
        type: 'coach.done',
        message: {
          id: 'ply-2',
          ply: 2,
          question: null,
          text: 'dxe5 makes no direct threat. Ask yourself what it prepares.',
          source: 'facts',
        },
      },
    ]);
  });

  it('judges the reason given for a move, even when only mistakes are coached', async () => {
    const { coach, messages } = setup('mistakes', blunderScript);
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3e5',
      ply: 1,
      byPlayer: true,
      reason: 'I attack the pawn',
    });
    await coach.idle();
    const done = messages.find((m) => m.type === 'coach.done');
    expect(done).toMatchObject({ message: { ply: 1, question: 'I attack the pawn' } });
    expect(coach.movesExplained()).toEqual([
      {
        ply: 1,
        text: 'I attack the pawn',
        comment: done?.type === 'coach.done' ? done.message.text : '',
        verdict: { class: 'blunder', best: 'Nd4' },
      },
    ]);
    coach.truncate(0);
    expect(coach.movesExplained()).toEqual([]);
  });

  it('still keeps a reason judged after the game closed, and sends nothing', async () => {
    const { coach, messages } = setup('mistakes', blunderScript);
    const move = { fenBefore: knight, startFen: knight, history: [], ply: 1, byPlayer: true };
    coach.moved({ ...move, uci: 'f3e5', reason: 'I attack the pawn' });
    coach.dispose();
    await coach.idle();
    expect(messages).toEqual([]);
    expect(coach.movesExplained()).toMatchObject([{ ply: 1, text: 'I attack the pawn' }]);
  });

  it('drops work on moves that were taken back', async () => {
    const { coach, messages } = setup('every', blunderScript);
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3e5',
      ply: 1,
      byPlayer: true,
    });
    coach.truncate(0);
    await coach.idle();
    expect(messages).toEqual([]);
    expect(coach.snapshot()).toMatchObject({ reviews: [], comments: [] });
  });

  it('answers a question, analysing the moves it names and the threat of the other side', async () => {
    const lines: string[] = [];
    const engine = fakeEngine();
    const messages: ServerMessage[] = [];
    const service = coachService();
    vi.spyOn(service, 'canAsk').mockResolvedValue(true);
    const coach = new GameCoach(
      { level: 'every', tone: 'neutral', lang: 'en' },
      {
        engine: { lines: (fen, n) => (lines.push(fen), engine.lines(fen, n)) },
        coach: service,
        subject: 'test',
        rating: 1200,
        send: (m) => messages.push(m),
      },
    );
    await coach.ask('q1', 'Why not Nc6?', '4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1', ['Ne5']);
    expect(lines).toEqual([
      '4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1',
      '4k3/8/3p4/4N3/8/8/8/4K3 b - - 0 1',
      '4k3/8/2Np4/8/8/8/8/4K3 b - - 1 1',
    ]);
    expect(messages.at(-1)).toMatchObject({
      type: 'coach.done',
      message: { id: 'q1', ply: null, question: 'Why not Nc6?', source: 'facts' },
    });
  });
  it('answers questions sent together one at a time', async () => {
    const service = coachService();
    let running = 0;
    let most = 0;
    vi.spyOn(service, 'ask').mockImplementation(async () => {
      most = Math.max(most, ++running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      return { text: 'An answer.', source: 'llm' };
    });
    const messages: ServerMessage[] = [];
    const coach = new GameCoach(
      { level: 'every', tone: 'neutral', lang: 'en' },
      {
        engine: fakeEngine(),
        coach: service,
        subject: 'test',
        rating: 1200,
        send: (m) => messages.push(m),
      },
    );
    const fen = '4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1';
    await Promise.all(['q1', 'q2', 'q3'].map((id) => coach.ask(id, 'Why?', fen, ['Ne5'])));
    expect(most).toBe(1);
    expect(messages.filter((m) => m.type === 'coach.done')).toHaveLength(3);
  });

  it('passes the simple words setting to the move comments and the answers', async () => {
    const service = coachService();
    const comment = vi.spyOn(service, 'commentMove');
    const ask = vi.spyOn(service, 'ask');
    const coach = new GameCoach(
      { level: 'mistakes', tone: 'neutral', lang: 'en', simple: true },
      {
        engine: fakeEngine(blunderScript),
        coach: service,
        subject: 'test',
        rating: 1200,
        send: () => {},
      },
    );
    coach.moved({
      fenBefore: knight,
      startFen: knight,
      history: [],
      uci: 'f3e5',
      ply: 1,
      byPlayer: true,
    });
    await coach.idle();
    await coach.ask('q1', 'Why not Nc6?', '4k3/8/3p4/4N3/8/8/8/4K3 w - - 0 1', ['Ne5']);
    expect(comment.mock.calls[0]![2]).toMatchObject({ simple: true });
    expect(ask.mock.calls[0]![1]).toMatchObject({ simple: true });
  });
});
