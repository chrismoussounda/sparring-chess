import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LESSONS } from '@sparring/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findMoveRivals } from './lessonCheck.js';
import { EnginePool } from './pool.js';

const binary =
  process.env.STOCKFISH_PATH ??
  fileURLToPath(new URL('../../../.engines/stockfish', import.meta.url));

describe.skipIf(!existsSync(binary) && !process.env.CI)('lesson tries', () => {
  let pool: EnginePool;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 4, options: { Threads: 1, Hash: 32 } });
  });
  afterAll(() => pool.close());

  it('accepts every move that is as good as a listed one', async () => {
    expect(await findMoveRivals(pool, LESSONS, 16)).toEqual([]);
  }, 120_000);
});
