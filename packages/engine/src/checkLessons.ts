// Lists lesson tries where a move that is not accepted scores about as well as an accepted one:
// pnpm --filter @sparring/engine lessons:check [depth]
import { fileURLToPath } from 'node:url';
import { LESSONS } from '@sparring/shared';
import { findMoveRivals } from './lessonCheck.js';
import { EnginePool } from './pool.js';

const path =
  process.env.STOCKFISH_PATH ??
  fileURLToPath(new URL('../../../.engines/stockfish', import.meta.url));
const pool = await EnginePool.create({ path, size: 4, options: { Threads: 1, Hash: 32 } });
try {
  const rivals = await findMoveRivals(pool, LESSONS, Number(process.argv[2] ?? 16));
  for (const r of rivals) {
    const listed = r.listed ? `${r.listed.move} ${r.listed.cp}` : 'not in the lines';
    const others = r.rivals.map((m) => `${m.move} ${m.cp}`).join(', ');
    console.log(`${r.lesson} ${r.idx}  ${r.fen}\n  listed ${listed}; as good: ${others}`);
  }
  console.log(rivals.length ? `${rivals.length} tries to fix` : 'every listed move stands alone');
  process.exitCode = rivals.length ? 1 : 0;
} finally {
  await pool.close();
}
