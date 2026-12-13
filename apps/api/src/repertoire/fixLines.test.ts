import { Coach, CoachBudget, MemoryStore } from '@sparring/coach';
import type { ExplorerPosition } from '@sparring/shared';
import { describe, expect, it } from 'vitest';
import type { LineEngine } from '../coach/gameCoach.js';
import { fixLines } from './fixLines.js';

const fix = {
  line: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'],
  habit: { uci: 'h7h6', san: 'h6' },
  fix: { uci: 'f8c5', san: 'Bc5' },
};
const options = { lang: 'en' as const, tone: 'neutral' as const, subject: 'player:1' };

const move = (uci: string, san: string, games: number) => ({
  uci,
  san,
  white: games,
  draws: 0,
  black: 0,
  averageRating: null,
  opening: null,
});

function coach(model: boolean) {
  const store = new MemoryStore();
  return new Coach({
    model: model
      ? {
          complete: async () => ({
            text: 'Bc5 develops.',
            inputTokens: 1,
            outputTokens: 1,
            refused: false,
          }),
        }
      : null,
    budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 10_000 }),
    cache: store,
    models: { fast: 'f', deep: 'd' },
  });
}

const engine: LineEngine = {
  lines: async (fen) =>
    fen.split(' ')[1] === 'w'
      ? [{ moves: ['c2c3', 'g8f6', 'd2d4'], score: { cp: -30 } }]
      : [{ moves: ['g8f6'], score: { cp: 25 } }],
};

describe('fixLines', () => {
  it('adds the common replies with the best answer, skipping rare ones', async () => {
    const explorer = async (): Promise<ExplorerPosition> => ({
      white: 0,
      draws: 0,
      black: 0,
      opening: null,
      moves: [move('e1g1', 'O-O', 300), move('c2c3', 'c3', 600), move('h2h3', 'h3', 20)],
    });
    const view = await fixLines(fix, { engine, coach: coach(true), explorer }, options);
    expect(view.fen).toBe('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3');
    expect(view.lines.map((l) => [l.kind, l.san.join(' '), l.games])).toEqual([
      ['engine', 'Bc5 c3 Nf6 d4', null],
      ['played', 'Bc5 c3 Nf6', 600],
      ['played', 'Bc5 O-O Nf6', 300],
    ]);
    expect(view.lines[1]?.share).toBeCloseTo(600 / 920);
    expect(view.lines.every((l) => l.text === 'Bc5 develops.')).toBe(true);
  });

  it('keeps the engine line when the explorer fails or the coach is off', async () => {
    const explorer = async (): Promise<ExplorerPosition> => {
      throw new Error('down');
    };
    const view = await fixLines(fix, { engine, coach: coach(false), explorer }, options);
    expect(view.lines).toEqual([
      expect.objectContaining({
        kind: 'engine',
        uci: ['f8c5', 'c2c3', 'g8f6', 'd2d4'],
        text: null,
      }),
    ]);
  });

  it('keeps the other lines when the engine fails on a reply', async () => {
    const explorer = async (): Promise<ExplorerPosition> => ({
      white: 0,
      draws: 0,
      black: 0,
      opening: null,
      moves: [move('e1g1', 'O-O', 300), move('c2c3', 'c3', 600)],
    });
    const flaky: LineEngine = {
      lines: async (fen) => {
        if (fen.startsWith('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/2P2N2')) throw new Error('busy');
        return engine.lines(fen, 1);
      },
    };
    const view = await fixLines(fix, { engine: flaky, coach: coach(false), explorer }, options);
    expect(view.lines.map((l) => [l.kind, l.san.join(' ')])).toEqual([
      ['engine', 'Bc5 c3 Nf6 d4'],
      ['played', 'Bc5 c3'],
      ['played', 'Bc5 O-O Nf6'],
    ]);
  });
});
