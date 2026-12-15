import { describe, expect, it } from 'vitest';
import {
  boardUci,
  checkedMove,
  uncheckedMove,
  materialBalance,
  playerMove,
  playerTurn,
  replyMove,
  startPuzzle,
  walkLine,
  withExchange,
} from './session.js';

// Scholar's mate set-up: White mates with Qxf7.
const FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const FORK = '4k3/8/8/8/8/8/1r3N2/4K3 w - - 0 1';
const only = (...line: string[]) => ({ line, steps: [] });

describe('puzzle session', () => {
  it("shows the opponent's move that led to a puzzle", () => {
    expect(startPuzzle(FEN, 'g8f6').lastMove).toEqual(['g8', 'f6']);
    expect(startPuzzle(FEN)).not.toHaveProperty('lastMove');
  });

  it('solves on the expected move or any mate', () => {
    const solved = playerMove(startPuzzle(FEN), only('h5f7'), 'h5f7');
    expect(solved).toMatchObject({ outcome: 'solved', index: 1, lastMove: ['h5', 'f7'] });
    expect(playerMove(startPuzzle(FEN), only('c4f7'), 'h5f7').outcome).toBe('solved');
  });

  it('fails on another move and keeps the position', () => {
    const failed = playerMove(startPuzzle(FEN), only('h5f7'), 'h5h4');
    expect(failed).toMatchObject({ outcome: 'failed', wrong: 'h5h4', fen: FEN, index: 0 });
  });

  it('plays the reply before the next player move', () => {
    const line = ['f2d3', 'b2b1', 'd3c1'];
    let state = playerMove(startPuzzle(FORK), only(...line), 'f2d3');
    expect(state.outcome).toBe('playing');
    expect(playerTurn(state)).toBe(false);
    state = replyMove(state, line);
    expect(playerTurn(state)).toBe(true);
    expect(playerMove(state, only(...line), 'd3c1').outcome).toBe('solved');
  });

  it('accepts another listed move that keeps the result', () => {
    const puzzle = {
      line: ['f2d3'],
      steps: [
        [
          { uci: 'f2d3', win: 60 },
          { uci: 'e1d1', win: 58 },
          { uci: 'e1f1', win: 40 },
        ],
      ],
    };
    expect(playerMove(startPuzzle(FORK), puzzle, 'e1d1')).toMatchObject({
      outcome: 'solved',
      preferred: { uci: 'f2d3', fen: FORK, played: 'e1d1', wins: { engine: 60, played: 58 } },
      lastMove: ['e1', 'd1'],
    });
    expect(playerMove(startPuzzle(FORK), puzzle, 'e1f1')).toMatchObject({
      outcome: 'failed',
      wrong: 'e1f1',
      fen: FORK,
    });
    expect(playerMove(startPuzzle(FORK), puzzle, 'f2h3').outcome).toBe('failed');
  });

  it('checks an unlisted move with a live evaluation', () => {
    const puzzle = {
      line: ['f2d3'],
      steps: [
        [
          { uci: 'f2d3', win: 60 },
          { uci: 'e1d1', win: 58 },
        ],
      ],
    };
    const checking = playerMove(startPuzzle(FORK), puzzle, 'f2h3');
    expect(checking).toMatchObject({ outcome: 'checking', lastMove: ['f2', 'h3'] });
    expect(checking.fen).not.toBe(FORK);
    expect(playerTurn(checking)).toBe(false);
    expect(checkedMove(checking, puzzle, 40, 36)).toMatchObject({
      outcome: 'solved',
      preferred: { uci: 'f2d3', fen: FORK, played: 'f2h3', wins: { engine: 40, played: 36 } },
      fen: checking.fen,
    });
    expect(checkedMove(checking, puzzle, 40, 30)).toMatchObject({
      outcome: 'failed',
      wrong: 'f2h3',
      fen: FORK,
      index: 0,
    });
  });

  it('takes back a move the engine could not check', () => {
    const puzzle = { line: ['f2d3'], steps: [[{ uci: 'f2d3', win: 60 }]] };
    const checking = playerMove(startPuzzle(FORK), puzzle, 'f2h3');
    const unchecked = uncheckedMove(checking);
    expect(unchecked).toMatchObject({ fen: FORK, index: 0, outcome: 'playing', unchecked: 'f2h3' });
    expect(playerTurn(unchecked)).toBe(true);
    expect(uncheckedMove(unchecked)).toBe(unchecked);
    expect(playerMove(unchecked, puzzle, 'f2d3').unchecked).toBeUndefined();
    expect(playerMove(unchecked, puzzle, 'f2h3')).toMatchObject({
      outcome: 'checking',
      unchecked: undefined,
    });
  });

  it('builds promotions from board moves', () => {
    const fen = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    expect(boardUci(fen, 'a7', 'a8', 'a7a8n')).toBe('a7a8n');
    expect(boardUci(fen, 'a7', 'a8', 'h1h2')).toBe('a7a8q');
    expect(boardUci(fen, 'h1', 'h2', undefined)).toBe('h1h2');
    expect(boardUci(fen, 'a7', 'a8', 'a7a8q', 'n')).toBe('a7a8n');
    expect(boardUci(fen, 'a7', 'a8', 'a7a8n', 'q')).toBe('a7a8q');
  });

  it('walks a line and counts the material at its end', () => {
    const steps = walkLine(FORK, ['f2d3', 'b2b1', 'd3c1', 'zzzz']);
    expect(steps.map((s) => s.uci)).toEqual(['f2d3', 'b2b1', 'd3c1']);
    expect(steps[0]!.lastMove).toEqual(['f2', 'd3']);
    expect(materialBalance(FORK, 'w')).toBe(-2);
    expect(materialBalance(walkLine(FORK, ['f2d3', 'e8d8', 'd3b2'])[2]!.fen, 'w')).toBe(3);
  });

  it('ends a line on a capture only once the exchange stops paying', () => {
    expect(withExchange('4k3/5p2/4p3/3P4/8/8/8/4K2R w - - 0 1', ['d5e6'])).toEqual([
      'd5e6',
      'f7e6',
    ]);
    expect(withExchange('4k3/5p2/4p3/3P4/8/8/8/4R2K w - - 0 1', ['d5e6'])).toEqual([
      'd5e6',
      'f7e6',
      'e1e6',
    ]);
    expect(withExchange('4k3/4q3/4p3/3P4/8/8/8/4R2K w - - 0 1', ['d5e6'])).toEqual(['d5e6']);
    expect(withExchange(FORK, ['f2d3', 'e8d8'])).toEqual(['f2d3', 'e8d8']);
  });
});
