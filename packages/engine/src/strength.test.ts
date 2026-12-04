import { describe, expect, it } from 'vitest';
import type { EnginePool } from './pool.js';
import type { AnalysisLine } from '@sparring/shared';
import { playMove } from './strength.js';

const lines: AnalysisLine[] = [
  { multipv: 1, depth: 6, score: { cp: 80 }, pv: ['e2e4'] },
  { multipv: 2, depth: 6, score: { cp: -400 }, pv: ['f2f3'] },
];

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
