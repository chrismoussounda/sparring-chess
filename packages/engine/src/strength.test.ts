import { describe, expect, it } from 'vitest';
import type { EnginePool } from './pool.js';
import type { AnalysisLine } from '@sparring/shared';
import { pickWeakMove, playMove, weakPlayParams } from './strength.js';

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

describe('playMove', () => {
  function fakePool(analyse: () => Promise<unknown>, usesTablebases = false) {
    const options: Record<string, unknown>[] = [];
    const engine = {
      alive: true,
      usesTablebases,
      setOptions: async (o: Record<string, unknown>) => void options.push(o),
      analyse,
    };
    const pool = { withEngine: (run: (e: typeof engine) => unknown) => run(engine) };
    return { pool: pool as unknown as EnginePool, options };
  }

  it('limits strength for the search, then restores full strength', async () => {
    const { pool, options } = fakePool(async () => ({ bestMove: 'e2e4', lines: [] }));
    await expect(playMove(pool, 'fen', { elo: 1500 })).resolves.toBe('e2e4');
    expect(options).toEqual([
      { UCI_LimitStrength: true, UCI_Elo: 1500 },
      { UCI_LimitStrength: false },
    ]);
  });

  it('restores full strength even when the search fails', async () => {
    const { pool, options } = fakePool(async () => {
      throw new Error('boom');
    });
    await expect(playMove(pool, 'fen', { elo: 2000 })).rejects.toThrow('boom');
    expect(options.at(-1)).toEqual({ UCI_LimitStrength: false });
  });

  it('caps the rating at the engine maximum', async () => {
    const { pool, options } = fakePool(async () => ({ bestMove: 'e2e4', lines: [] }));
    await playMove(pool, 'fen', { elo: 4000 });
    expect(options[0]).toEqual({ UCI_LimitStrength: true, UCI_Elo: 3190 });
  });

  it('samples from MultiPV lines below the engine minimum, without strength options', async () => {
    const { pool, options } = fakePool(async () => ({ bestMove: 'e2e4', lines }));
    await expect(playMove(pool, 'fen', { elo: 800, random: () => 0.99 })).resolves.toMatch(/\w/);
    expect(options).toEqual([]);
  });

  it('plays without tablebases, then probes them again', async () => {
    const weak = fakePool(async () => ({ bestMove: 'e2e4', lines }), true);
    await playMove(weak.pool, 'fen', { elo: 800, random: () => 0.99 });
    expect(weak.options).toEqual([{ SyzygyProbeLimit: 0 }, { SyzygyProbeLimit: 7 }]);

    const failing = fakePool(async () => {
      throw new Error('boom');
    }, true);
    await expect(playMove(failing.pool, 'fen', { elo: 1500 })).rejects.toThrow('boom');
    expect(failing.options.at(0)).toEqual({ SyzygyProbeLimit: 0 });
    expect(failing.options.at(-1)).toEqual({ SyzygyProbeLimit: 7 });
  });
});
