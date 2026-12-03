import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { EnginePool, syzygyOptions } from '@sparring/engine';
import { ENDGAME_LESSONS, tablebaseOutcome } from '@sparring/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { localTablebase } from '../tablebase/local.js';

const binary = fileURLToPath(new URL('../../../../.engines/stockfish', import.meta.url));
const tablebases = syzygyOptions(
  fileURLToPath(new URL('../../../../.engines/syzygy', import.meta.url)),
);

describe.skipIf(!existsSync(binary) || !tablebases.SyzygyPath)('ENDGAME_LESSONS', () => {
  let pool: EnginePool;

  beforeAll(async () => {
    pool = await EnginePool.create({ path: binary, size: 1, options: { Hash: 16, ...tablebases } });
  });
  afterAll(() => pool.close());

  it.each(ENDGAME_LESSONS.map((lesson) => [lesson.id, lesson] as const))(
    '%s reaches its goal with perfect play',
    async (_id, lesson) => {
      const position = await localTablebase(pool, tablebases.SyzygyPath!)(lesson.fen);
      expect(position).not.toBeNull();
      expect(tablebaseOutcome(position!.category)).toBe(lesson.goal);
      // A lesson where every move keeps the result teaches nothing about defence.
      if (lesson.goal === 'draw') {
        expect(position!.moves.some((m) => tablebaseOutcome(m.category) === 'loss')).toBe(true);
      }
    },
  );
});
