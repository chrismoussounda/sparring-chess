import { describe, expect, it } from 'vitest';
import { gameAccuracy, moveAccuracy } from './accuracy.js';
import { classifyMove, isError } from './classify.js';
import { winPercent, winPercentFromCp } from './win.js';

describe('winPercent', () => {
  it('follows the Lichess curve', () => {
    expect(winPercentFromCp(0)).toBe(50);
    expect(winPercentFromCp(100)).toBeCloseTo(59.1, 1);
    expect(winPercentFromCp(-300)).toBeCloseTo(24.9, 1);
    expect(winPercentFromCp(5000)).toBe(winPercentFromCp(1000));
  });

  it('counts a mate as the ceiling', () => {
    expect(winPercent({ mate: 3 })).toBe(winPercentFromCp(1000));
    expect(winPercent({ mate: -1 })).toBe(winPercentFromCp(-1000));
  });
});

describe('moveAccuracy', () => {
  it('is 100 when nothing is lost and falls with the loss', () => {
    expect(moveAccuracy(60, 60)).toBe(100);
    expect(moveAccuracy(60, 70)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(64.58, 2);
    expect(moveAccuracy(100, 0)).toBe(0);
  });
});

describe('gameAccuracy', () => {
  it('gives near-perfect accuracy to a steady game', () => {
    const accuracy = gameAccuracy([20, 25, 18, 22, 30, 25, 28, 20]);
    expect(accuracy.white).toBeGreaterThan(95);
    expect(accuracy.black).toBeGreaterThan(95);
  });

  it('only punishes the side that blundered', () => {
    const cps = [20, 25, 18, 22, -500, -480, -520, -490, -510, -500];
    const accuracy = gameAccuracy(cps);
    expect(accuracy.white).toBeLessThan(80);
    expect(accuracy.black).toBeGreaterThan(95);
  });

  it('handles a game that starts with Black to move', () => {
    const accuracy = gameAccuracy([600, 610], 'black');
    expect(accuracy.black).toBeLessThan(50);
    expect(accuracy.white).toBeGreaterThan(95);
  });

  it('has no accuracy without moves', () => {
    expect(gameAccuracy([])).toEqual({ white: null, black: null });
    expect(gameAccuracy([30]).black).toBeNull();
  });
});

describe('classifyMove', () => {
  const base = { played: 'e2e4', best: 'e2e4' };

  it('grades by the drop in winning chances', () => {
    expect(classifyMove({ ...base, before: { cp: 30 }, after: { cp: 30 } }).class).toBe('best');
    expect(
      classifyMove({ ...base, played: 'd2d4', before: { cp: 30 }, after: { cp: 20 } }).class,
    ).toBe('good');
    expect(
      classifyMove({ ...base, played: 'a2a3', before: { cp: 30 }, after: { cp: -30 } }).class,
    ).toBe('inaccuracy');
    expect(
      classifyMove({ ...base, played: 'a2a3', before: { cp: 30 }, after: { cp: -90 } }).class,
    ).toBe('mistake');
    expect(
      classifyMove({ ...base, played: 'a2a3', before: { cp: 30 }, after: { cp: -300 } }).class,
    ).toBe('blunder');
  });

  it('never grades the best move of the engine as an error', () => {
    const result = classifyMove({ ...base, before: { cp: 287 }, after: { cp: 213 } });
    expect(result.class).toBe('best');
    expect(result.drop).toBeGreaterThan(5);
  });

  it('calls throwing away a winning position a missed win', () => {
    const result = classifyMove({
      ...base,
      played: 'a2a3',
      before: { mate: 2 },
      after: { cp: 50 },
    });
    expect(result.class).toBe('missed-win');
    expect(isError(result.class)).toBe(true);
  });

  it('does not punish small slips in a won position', () => {
    expect(
      classifyMove({ ...base, played: 'a2a3', before: { cp: 900 }, after: { cp: 700 } }).class,
    ).toBe('good');
  });

  it('calls a sound sacrifice humans rarely find brilliant', () => {
    const sac = { ...base, before: { cp: 120 }, after: { cp: 120 }, sacrifice: true };
    expect(classifyMove(sac).class).toBe('brilliant');
    expect(classifyMove({ ...sac, humanProbability: 0.05 }).class).toBe('brilliant');
    expect(classifyMove({ ...sac, humanProbability: 0.6 }).class).toBe('best');
    expect(classifyMove({ ...sac, before: { cp: -400 }, after: { cp: -400 } }).class).toBe('best');
  });

  it('reports the win chances it used', () => {
    const result = classifyMove({ ...base, before: { cp: 0 }, after: { cp: -100 } });
    expect(result.winBefore).toBe(50);
    expect(result.drop).toBeCloseTo(9.1, 1);
  });
});
