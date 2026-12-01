import { describe, expect, it } from 'vitest';
import { boardUci, playerMove, playerTurn, replyMove, startPuzzle } from './session.js';

// Scholar's mate set-up: White mates with Qxf7.
const FEN = 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';
const FORK = '4k3/8/8/8/8/8/1r3N2/4K3 w - - 0 1';

describe('puzzle session', () => {
  it('solves on the expected move or any mate', () => {
    const solved = playerMove(startPuzzle(FEN), ['h5f7'], 'h5f7');
    expect(solved).toMatchObject({ outcome: 'solved', index: 1, lastMove: ['h5', 'f7'] });
    expect(playerMove(startPuzzle(FEN), ['c4f7'], 'h5f7').outcome).toBe('solved');
  });

  it('fails on another move and keeps the position', () => {
    const failed = playerMove(startPuzzle(FEN), ['h5f7'], 'h5h4');
    expect(failed).toMatchObject({ outcome: 'failed', wrong: 'h5h4', fen: FEN, index: 0 });
  });

  it('plays the reply before the next player move', () => {
    const line = ['f2d3', 'b2b1', 'd3c1'];
    let state = playerMove(startPuzzle(FORK), line, 'f2d3');
    expect(state.outcome).toBe('playing');
    expect(playerTurn(state)).toBe(false);
    state = replyMove(state, line);
    expect(playerTurn(state)).toBe(true);
    expect(playerMove(state, line, 'd3c1').outcome).toBe('solved');
  });

  it('builds promotions from board moves', () => {
    const fen = '8/P7/8/8/8/8/8/k6K w - - 0 1';
    expect(boardUci(fen, 'a7', 'a8', 'a7a8n')).toBe('a7a8n');
    expect(boardUci(fen, 'a7', 'a8', 'h1h2')).toBe('a7a8q');
    expect(boardUci(fen, 'h1', 'h2', undefined)).toBe('h1h2');
  });
});
