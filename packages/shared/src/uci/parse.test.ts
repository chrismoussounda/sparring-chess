import { describe, expect, it } from 'vitest';
import { goCommand, parseBestMove, parseInfo } from './parse.js';

describe('parseInfo', () => {
  it('reads depth, multipv, centipawn score and pv', () => {
    const line =
      'info depth 18 seldepth 24 multipv 2 score cp -35 nodes 812345 nps 1500000 hashfull 120 time 541 pv e7e5 g1f3 b8c6';
    expect(parseInfo(line)).toEqual({
      depth: 18,
      multipv: 2,
      score: { cp: -35 },
      pv: ['e7e5', 'g1f3', 'b8c6'],
    });
  });

  it('reads mate scores and defaults multipv to 1', () => {
    expect(parseInfo('info depth 5 score mate -2 pv h5f7 e8f7')).toEqual({
      depth: 5,
      multipv: 1,
      score: { mate: -2 },
      pv: ['h5f7', 'e8f7'],
    });
  });

  it('moves tablebase wins below forced mates', () => {
    const line = parseInfo('info depth 2 score cp 20000 tbhits 19 pv c2a2 e5e4');
    expect(line?.score).toEqual({ cp: 9500 });
  });

  it('ignores bound scores, lines without pv and other output', () => {
    expect(parseInfo('info depth 12 score cp 40 lowerbound pv e2e4')).toBeNull();
    expect(parseInfo('info depth 12 currmove e2e4 currmovenumber 1')).toBeNull();
    expect(parseInfo('info string NNUE evaluation using nn.nnue')).toBeNull();
    expect(parseInfo('readyok')).toBeNull();
  });
});

describe('parseBestMove', () => {
  it('reads the best move, ignoring the ponder move', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
  });

  it('returns null when there is no legal move', () => {
    expect(parseBestMove('bestmove (none)')).toBeNull();
  });

  it('returns undefined for other lines', () => {
    expect(parseBestMove('info depth 1')).toBeUndefined();
  });
});

describe('goCommand', () => {
  it('builds each kind of limit', () => {
    expect(goCommand({ depth: 12 })).toBe('go depth 12');
    expect(goCommand({ movetimeMs: 300 })).toBe('go movetime 300');
    expect(goCommand({ nodes: 1 })).toBe('go nodes 1');
    expect(goCommand({ depth: 12 }, ['e2e4', 'd2d4'])).toBe('go depth 12 searchmoves e2e4 d2d4');
  });
});
