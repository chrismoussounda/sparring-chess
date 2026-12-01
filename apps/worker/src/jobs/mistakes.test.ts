import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { analyseGame, type LinesProvider } from './analyse.js';
import { baseTimeMs, extractMistakes } from './mistakes.js';

const SCHOLAR = [
  '[TimeControl "60"]',
  '[Result "1-0"]',
  '',
  '1. e4 {[%clk 0:01:00]} 1... e5 {[%clk 0:00:59]} 2. Bc4 {[%clk 0:00:58]} 2... Nc6 {[%clk 0:00:30]}',
  '3. Qh5 {[%clk 0:00:57]} 3... Nf6 {[%clk 0:00:05]} 4. Qxf7# {[%clk 0:00:56]} 1-0',
].join('\n');

const mateInOne: LinesProvider = {
  async lines(fen) {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    const mate = moves.find((m) => {
      const next = new Chess(fen);
      next.move(m.lan);
      return next.isCheckmate();
    });
    if (mate) return [{ moves: [mate.lan], score: { mate: 1 } }];
    return moves.length ? [{ moves: [moves[0]!.lan], score: { cp: 0 } }] : [];
  },
};

describe('extractMistakes', () => {
  it('keeps only the player’s own mistakes, with their context', async () => {
    const analysis = await analyseGame(SCHOLAR, mateInOne);
    const [blunder, ...rest] = extractMistakes({ myColor: 'black', timeControl: '60' }, analysis);
    expect(rest).toEqual([]);
    expect(blunder).toMatchObject({
      ply: 6,
      played: 'g8f6',
      classification: 'blunder',
      phase: 'opening',
      timeTrouble: true,
    });
    expect(blunder!.best).toBe(blunder!.bestLine[0]);
    expect(blunder!.allowedMotifs).toEqual(expect.arrayContaining(['mate', 'oneMove', 'mateIn1']));
    expect(blunder!.context).toMatchObject({
      openingMoves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'],
      phase: 'opening',
      materialSig: expect.any(String),
    });
    expect(blunder!.context.familyId).toMatch(/^mateIn1\|opening\|/);
    expect(BigInt(blunder!.context.blackPawns)).toBeGreaterThan(0n);

    expect(extractMistakes({ myColor: 'white', timeControl: '60' }, analysis)).toEqual([]);
  });

  it('only flags time trouble when the base time is known', async () => {
    const analysis = await analyseGame(SCHOLAR, mateInOne);
    const [daily] = extractMistakes({ myColor: 'black', timeControl: '1/86400' }, analysis);
    expect(daily?.timeTrouble).toBe(false);
  });
});

describe('baseTimeMs', () => {
  it('reads the starting time of live games only', () => {
    expect(baseTimeMs('180+2')).toBe(180_000);
    expect(baseTimeMs('600')).toBe(600_000);
    expect(baseTimeMs('1/86400')).toBeNull();
    expect(baseTimeMs('-')).toBeNull();
    expect(baseTimeMs(null)).toBeNull();
  });
});
