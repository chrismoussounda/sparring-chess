import { describe, expect, it } from 'vitest';
import { formatScore, whiteBarPercent, whiteScore } from './evaluation.js';
import { buildHint } from './hints.js';

describe('evaluation', () => {
  it('turns side-to-move scores into White scores', () => {
    expect(whiteScore({ cp: 40 }, 'white')).toEqual({ cp: 40 });
    expect(whiteScore({ cp: 40 }, 'black')).toEqual({ cp: -40 });
    expect(whiteScore({ mate: 2 }, 'black')).toEqual({ mate: -2 });
  });

  it('formats pawns and mates', () => {
    expect(formatScore({ cp: 123 })).toBe('+1.2');
    expect(formatScore({ cp: -50 })).toBe('-0.5');
    expect(formatScore({ cp: -4 })).toBe('0.0');
    expect(formatScore({ mate: 3 })).toBe('#3');
    expect(formatScore({ mate: -1 })).toBe('-#1');
  });

  it('shows tablebase results as such, with a full bar', () => {
    expect(formatScore({ cp: 9480 })).toBe('+TB');
    expect(formatScore({ cp: -9480 })).toBe('-TB');
    expect(whiteBarPercent({ cp: 9480 })).toBe(100);
    expect(whiteBarPercent({ cp: -9480 })).toBe(0);
  });

  it('fills the bar by win chances', () => {
    expect(whiteBarPercent({ cp: 0 })).toBe(50);
    expect(whiteBarPercent({ cp: 300 })).toBeGreaterThan(70);
    expect(whiteBarPercent({ cp: -300 })).toBeLessThan(30);
    expect(whiteBarPercent({ mate: 4 })).toBe(100);
    expect(whiteBarPercent({ mate: -4 })).toBe(0);
  });
});

const line = (multipv: number, cp: number, move: string) => ({
  multipv,
  depth: 16,
  score: { cp },
  pv: [move],
});

describe('buildHint', () => {
  it('flags a capture as a tactic and names the piece', () => {
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const hint = buildHint(fen, {
      bestMove: 'e4d5',
      lines: [line(1, 60, 'e4d5'), line(2, 10, 'b1c3')],
    });
    expect(hint).toEqual({ tactic: true, from: 'e4', to: 'd5', piece: 'p', san: 'exd5' });
  });

  it('flags a quiet move far better than the alternative', () => {
    const hint = buildHint('4k3/8/8/8/8/8/8/R3K3 w Q - 0 1', {
      bestMove: 'a1a7',
      lines: [line(1, 900, 'a1a7'), line(2, 500, 'e1d2')],
    });
    expect(hint?.tactic).toBe(true);
  });

  it('reports a quiet position when the top moves are close', () => {
    const hint = buildHint('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {
      bestMove: 'g1f3',
      lines: [line(1, 30, 'g1f3'), line(2, 25, 'e2e4')],
    });
    expect(hint).toMatchObject({ tactic: false, piece: 'n', from: 'g1', san: 'Nf3' });
  });
});
