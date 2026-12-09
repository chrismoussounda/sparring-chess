import { Coach, CoachBudget, MemoryStore } from '@sparring/coach';
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import { askCoach, namedMoves, opponentThreat, passedTurn } from './ask.js';

const SHILLING = 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'.split(' ');

const fenAfter = (sans: readonly string[]) => {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess.fen();
};

describe('namedMoves', () => {
  it('finds a move legal in the current position, typed without the capture sign', () => {
    const line = SHILLING.slice(0, 8);
    const moves = namedMoves(fenAfter(line), 'What about Nf7?', 'en', line);
    expect(moves.map((m) => [m.san, m.instead])).toEqual([['Nxf7', undefined]]);
  });

  it('looks earlier in the line for a move asked in place of another', () => {
    const moves = namedMoves(
      fenAfter(SHILLING),
      'what if he plays bf7 instead of nf7, on 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4 4.Nxe5 Qg5 5.Nxf7',
      'en',
      SHILLING,
    );
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ san: 'Bxf7+', instead: 'Nxf7' });
    expect(moves[0]!.before).toBe(fenAfter(SHILLING.slice(0, 8)));
  });

  it('reads French piece letters', () => {
    const moves = namedMoves(fenAfter(SHILLING), 'Et si Ff7 au lieu de Cf7 ?', 'fr', SHILLING);
    expect(moves.map((m) => m.san)).toEqual(['Bxf7+']);
  });

  it('does not read a move played in the line as an alternative to another', () => {
    const line = ['e4', 'e5', 'Nf3'];
    expect(namedMoves(fenAfter(line), 'Why did I play Nf3?', 'en', line)).toEqual([]);
  });

  it('stays fast on a long line and a long question', () => {
    const chess = new Chess();
    const line: string[] = [];
    for (let i = 0; i < 300; i++) {
      const moves = chess.moves();
      if (moves.length === 0) break;
      line.push(chess.move(moves[(i * 7) % moves.length]!).san);
    }
    const started = performance.now();
    namedMoves(chess.fen(), 'zz '.repeat(160), 'en', line);
    expect(performance.now() - started).toBeLessThan(3000);
  });

  it('ignores earlier positions when the line does not lead to the position', () => {
    expect(namedMoves(fenAfter(SHILLING), 'What about Bf7?', 'en', ['d4'])).toEqual([]);
  });
});

describe('opponentThreat', () => {
  const scholar = fenAfter(['e4', 'e5', 'Bc4', 'Nc6', 'Qf3']);

  it('passes the turn, and cannot while the side to move is in check', () => {
    expect(passedTurn(scholar)).toBe(
      'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 3 4',
    );
    expect(passedTurn(fenAfter(['e4', 'f5', 'Qh5+']))).toBeNull();
  });

  it('reports a mate the other side threatens', () => {
    const passed = passedTurn(scholar)!;
    expect(opponentThreat(passed, { moves: ['f3f7'], score: { mate: 1 } }, { cp: -30 })).toEqual({
      fen: passed,
      moves: ['Qxf7#'],
      score: { mate: 1 },
    });
  });

  it('ignores a best move that gains little over the current eval', () => {
    const passed = passedTurn(scholar)!;
    expect(opponentThreat(passed, { moves: ['f3f7'], score: { cp: 120 } }, { cp: -30 })).toBe(
      undefined,
    );
    expect(opponentThreat(passed, { moves: ['f3f7'], score: { cp: 300 } }, { cp: -30 })).toEqual(
      expect.objectContaining({ moves: ['Qxf7#'] }),
    );
    expect(opponentThreat(passed, undefined, { cp: 0 })).toBeUndefined();
  });
});

describe('askCoach', () => {
  it('runs only one engine search when the coach cannot answer', async () => {
    const store = new MemoryStore();
    const coach = new Coach({
      model: null,
      budget: new CoachBudget(store, { messagesPerPlayer: 20, tokensPerDay: 1000 }),
      cache: store,
      models: { fast: 'fast', deep: 'deep' },
    });
    const lines = vi.fn(async () => [{ moves: ['e7e5'], score: { cp: -20 } }]);
    const fen = fenAfter(['e4']);
    const result = await askCoach({ lines }, coach, {
      fen,
      question: 'Is Nf6 good?',
      history: ['e4'],
      lang: 'en',
      tone: 'encouraging',
      subject: 'ip:1',
    });
    expect(result.source).toBe('facts');
    expect(lines.mock.calls).toEqual([[fen, 1]]);
  });
});
