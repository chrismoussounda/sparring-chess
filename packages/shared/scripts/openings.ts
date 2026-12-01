// Builds src/games/openings.json from Lichess's chess-openings TSV files (CC0):
// node scripts/openings.ts <path to a clone of github.com/lichess-org/chess-openings>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';

const dir = process.argv[2];
if (!dir) throw new Error('usage: node scripts/openings.ts <chess-openings dir>');

const table: Record<string, [string, string]> = {};
for (const file of ['a', 'b', 'c', 'd', 'e']) {
  const rows = readFileSync(join(dir, `${file}.tsv`), 'utf8')
    .trim()
    .split('\n')
    .slice(1);
  for (const row of rows) {
    const [eco = '', name = '', pgn = ''] = row.split('\t');
    const chess = new Chess();
    chess.loadPgn(pgn);
    table[chess.fen().split(' ').slice(0, 4).join(' ')] = [eco, name];
  }
}
writeFileSync(
  new URL('../src/games/openings.json', import.meta.url),
  `{\n${Object.entries(table)
    .map(([key, value]) => `  ${JSON.stringify(key)}: ${JSON.stringify(value)}`)
    .join(',\n')}\n}\n`,
);
console.log(Object.keys(table).length, 'positions');
