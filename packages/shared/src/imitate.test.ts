import { describe, expect, it } from 'vitest';
import { imitateThinkTime, pickTreeMove, styleBias } from './imitate.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
// White's knight on f3 can take the knight on e5, which d6 takes back.
const TRADE = 'r1bqkb1r/ppp2ppp/3p4/4n3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 1';

describe('pickTreeMove', () => {
  const moves = [
    { uci: 'e2e4', white: 5, draws: 1, black: 2 },
    { uci: 'd2d4', white: 1, draws: 0, black: 1 },
    { uci: 'g1f3', white: 1, draws: 0, black: 0 },
  ];

  it('weights moves by games and skips one-offs', () => {
    expect(pickTreeMove(moves, () => 0)).toBe('e2e4');
    expect(pickTreeMove(moves, () => 0.79)).toBe('e2e4');
    expect(pickTreeMove(moves, () => 0.81)).toBe('d2d4');
    expect(pickTreeMove(moves, () => 0.999)).toBe('d2d4');
  });

  it('returns null off their book', () => {
    expect(pickTreeMove([], () => 0.5)).toBeNull();
    expect(pickTreeMove([moves[2]!], () => 0.5)).toBeNull();
  });
});

describe('styleBias', () => {
  it('leans toward trades and captures, renormalised', () => {
    const policy = { f3e5: 0.2, d2d4: 0.8 };
    const biased = styleBias(policy, TRADE, { aggression: 0.5, tradeTendency: 1 });
    expect(biased.f3e5).toBeCloseTo((0.2 * 3) / (0.2 * 3 + 0.8));
    expect(biased.f3e5! + biased.d2d4!).toBeCloseTo(1);
  });

  it('leaves quiet positions alone and drops illegal moves', () => {
    const biased = styleBias({ e2e4: 0.5, d2d4: 0.4, e2e5: 0.1 }, START, {
      aggression: 1,
      tradeTendency: 1,
    });
    expect(biased.e2e4).toBeCloseTo(0.5 / 0.9);
    expect(biased.e2e5).toBe(0);
  });
});

describe('imitateThinkTime', () => {
  const clock = {
    games: 10,
    phaseShare: { opening: 0.2, middlegame: 0.5, endgame: 0.3 },
    moveShare: { opening: 0.005, middlegame: 0.02, endgame: 0.01 },
    timeTrouble: 0,
  };

  it('uses their share of the base time for the phase', () => {
    expect(imitateThinkTime(clock, START, 0, 600_000, () => 0.5)).toBe(3000);
  });

  it('is null without clock habits', () => {
    expect(imitateThinkTime(null, START, 0, 600_000, () => 0.5)).toBeNull();
    expect(imitateThinkTime(clock, START, 0, 0, () => 0.5)).toBeNull();
  });
});
