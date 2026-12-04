import { describe, expect, it } from 'vitest';
import {
  bestTablebaseMove,
  invertCategory,
  pieceCount,
  tablebaseOutcome,
  type TablebaseMove,
  type TablebasePosition,
} from './tablebase.js';
import { tablebaseQuerySchema } from './tablebase.schema.js';

const move = (uci: string, over: Partial<TablebaseMove>): TablebaseMove => ({
  uci,
  san: uci,
  category: 'draw',
  dtz: null,
  dtm: null,
  checkmate: false,
  stalemate: false,
  ...over,
});

const position = (moves: TablebaseMove[]): TablebasePosition => ({
  category: 'draw',
  dtz: null,
  dtm: null,
  checkmate: false,
  stalemate: false,
  moves,
  source: 'lichess',
});

describe('tablebase results', () => {
  it('turns a result round for the other side', () => {
    expect(invertCategory('win')).toBe('loss');
    expect(invertCategory('cursed-win')).toBe('blessed-loss');
    expect(invertCategory('draw')).toBe('draw');
  });

  it('counts cursed wins and blessed losses as draws over the board', () => {
    expect(tablebaseOutcome('cursed-win')).toBe('draw');
    expect(tablebaseOutcome('blessed-loss')).toBe('draw');
    expect(tablebaseOutcome('maybe-win')).toBe('win');
    expect(tablebaseOutcome('loss')).toBe('loss');
  });

  it('counts the pieces of a position', () => {
    expect(pieceCount('8/8/8/4k3/8/8/2R5/4K3 w - - 0 1')).toBe(3);
    expect(pieceCount('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')).toBe(32);
  });

  it('accepts positions the tablebase covers only', () => {
    expect(tablebaseQuerySchema.safeParse({ fen: '8/8/8/4k3/8/8/2R5/4K3 w - - 0 1' }).success).toBe(
      true,
    );
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(tablebaseQuerySchema.safeParse({ fen: start }).success).toBe(false);
    expect(tablebaseQuerySchema.safeParse({ fen: 'nonsense' }).success).toBe(false);
    // Black to move while the c5 pawn attacks the white king: Stockfish crashes on these.
    const kingTaken = '8/2k5/8/2p5/3K4/8/1P6/6r1 b - - 0 1';
    expect(tablebaseQuerySchema.safeParse({ fen: kingTaken }).success).toBe(false);
  });
});

describe('bestTablebaseMove', () => {
  it('mates at once, otherwise wins by the shortest way', () => {
    const moves = [
      move('a1a2', { category: 'win', dtm: 9 }),
      move('a1a3', { category: 'win', dtm: 3 }),
      move('a1a4', { category: 'draw' }),
    ];
    expect(bestTablebaseMove(position(moves))?.uci).toBe('a1a3');
    expect(
      bestTablebaseMove(position([...moves, move('a1a8', { category: 'win', checkmate: true })]))
        ?.uci,
    ).toBe('a1a8');
  });

  it('prefers a draw to a loss, and a cursed win to a plain draw', () => {
    expect(
      bestTablebaseMove(
        position([move('a', { category: 'loss', dtm: -40 }), move('b', { category: 'draw' })]),
      )?.uci,
    ).toBe('b');
    expect(
      bestTablebaseMove(
        position([move('a', { category: 'draw' }), move('b', { category: 'cursed-win' })]),
      )?.uci,
    ).toBe('b');
  });

  it('resists as long as possible when every move loses', () => {
    const moves = [
      move('a', { category: 'loss', dtm: -12 }),
      move('b', { category: 'loss', dtm: -30 }),
      move('c', { category: 'loss', dtz: -50 }),
    ];
    expect(bestTablebaseMove(position(moves))?.uci).toBe('c');
  });

  it('promotes to a queen when an underpromotion wins as fast', () => {
    const moves = [
      move('h7h8r', { category: 'win' }),
      move('h7h8q', { category: 'win' }),
      move('g7g8', { category: 'draw' }),
    ];
    expect(bestTablebaseMove(position(moves))?.uci).toBe('h7h8q');
    expect(
      bestTablebaseMove(
        position([
          move('h7h8n', { category: 'win', dtm: 5 }),
          move('h7h8q', { category: 'win', dtm: 9 }),
        ]),
      )?.uci,
    ).toBe('h7h8n');
  });

  it('keeps the tablebase order between draws and finds nothing without moves', () => {
    expect(
      bestTablebaseMove(position([move('a', {}), move('b', {}), move('c', { category: 'loss' })]))
        ?.uci,
    ).toBe('a');
    expect(bestTablebaseMove(position([]))).toBeNull();
  });
});
