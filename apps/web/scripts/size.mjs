// Fails the build when the JavaScript a phone downloads grows past its budget.
// Usage: node scripts/size.mjs [dist]
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const BUDGETS_KB = { firstLoad: 150, lazyChunk: 40 };

const dist = process.argv[2] ?? 'dist';
const gzipKb = (file) => gzipSync(readFileSync(join(dist, file))).length / 1024;

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const firstLoad = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
const lazy = readdirSync(join(dist, 'assets'))
  .filter((f) => f.endsWith('.js') && !firstLoad.includes(`assets/${f}`))
  .map((f) => ({ file: f, kb: gzipKb(join('assets', f)) }))
  .sort((a, b) => b.kb - a.kb);

const results = [
  ['first load', firstLoad.reduce((sum, f) => sum + gzipKb(f), 0), BUDGETS_KB.firstLoad],
  [`largest lazy chunk (${lazy[0].file})`, lazy[0].kb, BUDGETS_KB.lazyChunk],
];
let failed = false;
for (const [name, kb, budget] of results) {
  const over = kb > budget;
  failed ||= over;
  console.log(`${over ? 'OVER' : 'ok  '} ${name}: ${kb.toFixed(1)} KB gzip (budget ${budget} KB)`);
}
process.exit(failed ? 1 : 0);
