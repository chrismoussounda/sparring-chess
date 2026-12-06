import { describe, expect, it } from 'vitest';
import type { AnalysisLine } from '../uci/types.js';
import {
  engineAcceptsDraw,
  engineThinkTime,
  OPENING_THINK_MS,
  pickWeakMove,
  playerResult,
  weakPlayParams,
} from './bot.js';

const line = (multipv: number, cp: number, move: string): AnalysisLine => ({
  multipv,
  depth: 6,
  score: { cp },
  pv: [move],
});

const lines = [
  line(1, 80, 'e2e4'),
  line(2, 60, 'd2d4'),
  line(3, -150, 'g2g4'),
  line(4, -400, 'f2f3'),
];

const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length] ?? 0;
};

describe('weakPlayParams', () => {
  it('searches deeper and errs less as the rating rises', () => {
    const low = weakPlayParams(400);
    const high = weakPlayParams(1300);
    expect(high.depth).toBeGreaterThan(low.depth);
    expect(high.temperatureCp).toBeLessThan(low.temperatureCp);
    expect(high.blunderRate).toBeLessThan(low.blunderRate);
  });

  it('clamps ratings outside the range', () => {
    expect(weakPlayParams(100)).toEqual(weakPlayParams(400));
  });
});

describe('pickWeakMove', () => {
  it('blunders into the worse half when the blunder roll hits', () => {
    expect(pickWeakMove(lines, 400, sequence(0, 0.99))).toBe('f2f3');
  });

  it('otherwise favours the best moves', () => {
    expect(pickWeakMove(lines, 1300, sequence(0.99, 0))).toBe('e2e4');
  });

  it('prefers good moves much more at 1300 than at 400', () => {
    const rate = (elo: number) => {
      let seed = 1;
      const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      let good = 0;
      for (let i = 0; i < 2000; i++)
        if (['e2e4', 'd2d4'].includes(pickWeakMove(lines, elo, random)!)) good++;
      return good / 2000;
    };
    expect(rate(1300)).toBeGreaterThan(0.9);
    expect(rate(400)).toBeLessThan(rate(1300) - 0.15);
  });

  it('returns null without candidates', () => {
    expect(pickWeakMove([], 800)).toBeNull();
  });
});

const tenPlusFive = { initialMs: 600_000, incrementMs: 5_000 };

describe('engineThinkTime', () => {
  it('moves faster in the opening than in the middlegame', () => {
    const at = (ply: number) =>
      engineThinkTime({ timeControl: tenPlusFive, remainingMs: 600_000, ply, random: () => 0.5 });
    expect(at(4)).toBeLessThan(at(30));
  });

  it('plays opening moves within a few seconds in a long game', () => {
    const think = (random: () => number) =>
      engineThinkTime({
        timeControl: { initialMs: 900_000, incrementMs: 0 },
        remainingMs: 900_000,
        ply: 1,
        random,
      });
    expect(think(() => 1)).toBe(OPENING_THINK_MS * 1.4);
    expect(think(() => 0)).toBe(OPENING_THINK_MS * 0.6);
  });

  it('never spends more than an eighth of the remaining time', () => {
    const think = engineThinkTime({
      timeControl: tenPlusFive,
      remainingMs: 2_000,
      ply: 40,
      random: () => 1,
    });
    expect(think).toBeLessThanOrEqual(250);
  });

  it('stays within a couple of seconds when untimed', () => {
    for (const random of [() => 0, () => 1]) {
      const think = engineThinkTime({ timeControl: null, remainingMs: null, ply: 40, random });
      expect(think).toBeGreaterThanOrEqual(400);
      expect(think).toBeLessThanOrEqual(2_500);
    }
  });
});

describe('engineAcceptsDraw', () => {
  it('accepts when losing at any time', () => {
    expect(engineAcceptsDraw(-250, 4)).toBe(true);
  });

  it('accepts a level position only after the opening', () => {
    expect(engineAcceptsDraw(0, 10)).toBe(false);
    expect(engineAcceptsDraw(0, 40)).toBe(true);
    expect(engineAcceptsDraw(150, 40)).toBe(false);
  });
});

describe('playerResult', () => {
  it('reads the result from the player’s side', () => {
    expect(playerResult({ result: '1-0', reason: 'checkmate' }, 'white')).toBe('win');
    expect(playerResult({ result: '1-0', reason: 'resign' }, 'black')).toBe('loss');
    expect(playerResult({ result: '1/2-1/2', reason: 'agreement' }, 'black')).toBe('draw');
  });
});
