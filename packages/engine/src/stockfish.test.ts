import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isTablebaseScore } from '@sparring/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EnginePool } from './pool.js';
import { playMove } from './strength.js';
import { syzygyOptions } from './syzygy.js';
import { EngineTimeoutError, UciEngine } from './uci-engine.js';

const binary =
  process.env.STOCKFISH_PATH ??
  fileURLToPath(new URL('../../../.engines/stockfish', import.meta.url));
const tablebases = syzygyOptions(
  fileURLToPath(new URL('../../../.engines/syzygy', import.meta.url)),
);
const ROOK_ENDING = '8/8/8/4k3/8/8/2R5/4K3 w - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const MATE_IN_ONE = '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1';
const CHECKMATED = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';

describe.skipIf(!existsSync(binary) && !process.env.CI)('Stockfish', () => {
  let pool: EnginePool;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 2, options: { Threads: 1, Hash: 16 } });
  });
  afterAll(() => pool.close());

  it('finds a back-rank mate in one', async () => {
    const analysis = await pool.analyse(MATE_IN_ONE, { limit: { depth: 6 } });
    expect(analysis.bestMove).toBe('d1d8');
    expect(analysis.lines[0]?.score).toEqual({ mate: 1 });
  });

  it('returns MultiPV lines best first', async () => {
    const analysis = await pool.analyse(START, { limit: { depth: 8 }, multiPv: 3 });
    expect(analysis.lines.map((l) => l.multipv)).toEqual([1, 2, 3]);
    expect(analysis.lines[0]?.pv[0]).toBe(analysis.bestMove);
  });

  it('reports no move in a checkmated position', async () => {
    const analysis = await pool.analyse(CHECKMATED, { limit: { depth: 4 } });
    expect(analysis.bestMove).toBeNull();
  });

  it('runs more jobs than engines', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }, () => pool.analyse(START, { limit: { depth: 4 } })),
    );
    expect(results.every((r) => r.bestMove !== null)).toBe(true);
  });

  it('plays a legal move at low and at limited strength', async () => {
    const weak = await playMove(pool, START, { elo: 600, random: () => 0.5 });
    const limited = await playMove(pool, START, { elo: 1500, movetimeMs: 100 });
    expect(weak).toMatch(/^[a-h][1-8][a-h][1-8]$/);
    expect(limited).toMatch(/^[a-h][1-8][a-h][1-8]$/);
  });

  it('replaces an engine that crashed', async () => {
    const crashing = pool.withEngine(async (engine: UciEngine) => {
      (engine as unknown as { process: { kill: () => void } }).process.kill();
      await engine.analyse(START, { limit: { depth: 2 } });
    });
    await expect(crashing).rejects.toThrow();
    const after = await Promise.all([
      pool.analyse(START, { limit: { depth: 4 } }),
      pool.analyse(START, { limit: { depth: 4 } }),
    ]);
    expect(after.every((r) => r.bestMove)).toBe(true);
  });

  it('fails the search when the engine input pipe breaks', async () => {
    const broken = pool.withEngine(async (engine: UciEngine) => {
      const search = engine.analyse(START, { limit: { depth: 30 } });
      const { stdin } = (engine as unknown as { process: { stdin: NodeJS.EventEmitter } }).process;
      stdin.emit('error', Object.assign(new Error('write EPIPE'), { code: 'EPIPE' }));
      await search;
    });
    await expect(broken).rejects.toThrow('EPIPE');
  });

  it.skipIf(process.platform === 'win32')(
    'runs the engine outside the terminal process group',
    async () => {
      const pid = await pool.withEngine(
        async (engine: UciEngine) =>
          (engine as unknown as { process: { pid: number } }).process.pid,
      );
      // Signal 0 only checks that a group led by the engine exists.
      expect(() => process.kill(-pid, 0)).not.toThrow();
    },
  );

  it('stops an engine that does not answer in time', async () => {
    const engine = new UciEngine({ path: binary, timeoutMs: 1000 });
    await engine.start();
    await expect(engine.analyse(START, { limit: { movetimeMs: 5000 } })).rejects.toThrow(
      EngineTimeoutError,
    );
    expect(engine.alive).toBe(false);
  }, 40_000);
});

describe.skipIf(!existsSync(binary) && !process.env.CI)('Elastic engine pool', () => {
  it(
    'starts engines for work and quits them after the idle time',
    { timeout: 30_000 },
    async () => {
      const pool = await EnginePool.create({
        path: binary,
        size: 3,
        min: 1,
        // Longer than an engine takes to load its network, or the warm one quits mid-test.
        idleMs: 4000,
        options: { Threads: 1, Hash: 16 },
      });
      try {
        expect(pool.engines).toBe(1);
        await Promise.all(
          Array.from({ length: 6 }, () => pool.analyse(START, { limit: { depth: 4 } })),
        );
        expect(pool.engines).toBe(3);
        await new Promise((resolve) => setTimeout(resolve, 4500));
        expect(pool.engines).toBe(1);
        const again = await pool.analyse(START, { limit: { depth: 4 } });
        expect(again.bestMove).not.toBeNull();
      } finally {
        await pool.close();
      }
    },
  );

  it('starts with no engine when min is 0', async () => {
    const pool = await EnginePool.create({ path: binary, size: 2, min: 0, idleMs: 200 });
    try {
      expect(pool.engines).toBe(0);
      const analysis = await pool.analyse(MATE_IN_ONE, { limit: { depth: 6 } });
      expect(analysis.bestMove).toBe('d1d8');
      await new Promise((resolve) => setTimeout(resolve, 600));
      expect(pool.engines).toBe(0);
    } finally {
      await pool.close();
    }
  });

  it('fails the job when the engine cannot start', async () => {
    const pool = await EnginePool.create({ path: `${binary}-missing`, size: 1, min: 0 });
    await expect(pool.analyse(START, { limit: { depth: 2 } })).rejects.toThrow();
    expect(pool.engines).toBe(0);
    await pool.close();
  });

  it('fails every queued job when engines cannot start', async () => {
    const pool = await EnginePool.create({ path: `${binary}-missing`, size: 1, min: 0 });
    const search = { limit: { depth: 2 } };
    const jobs = [pool.analyse(START, search), pool.analyse(START, search)];
    await expect(Promise.allSettled(jobs)).resolves.toMatchObject([
      { status: 'rejected' },
      { status: 'rejected' },
    ]);
    await pool.close();
  });
});

describe.skipIf(!existsSync(binary) || !tablebases.SyzygyPath)('Stockfish with Syzygy', () => {
  let pool: EnginePool;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 1, options: { Hash: 16, ...tablebases } });
  });
  afterAll(() => pool.close());

  it('knows a rook ending is won, before and after playing an opponent move', async () => {
    const before = await pool.analyse(ROOK_ENDING, { limit: { depth: 2 } });
    expect(isTablebaseScore(before.lines[0]!.score)).toBe(true);
    expect(await playMove(pool, ROOK_ENDING, { elo: 1500, movetimeMs: 50 })).toMatch(/^[a-h]/);
    const after = await pool.analyse(ROOK_ENDING, { limit: { depth: 2 } });
    expect(isTablebaseScore(after.lines[0]!.score)).toBe(true);
  });
});
