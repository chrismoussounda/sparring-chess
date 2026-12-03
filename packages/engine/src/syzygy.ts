import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Stockfish's SyzygyPath when `path` holds tablebase files, nothing otherwise. */
export function syzygyOptions(path: string | undefined): { SyzygyPath?: string } {
  if (!path) return {};
  const dir = resolve(path);
  try {
    return readdirSync(dir).some((name) => name.endsWith('.rtbw')) ? { SyzygyPath: dir } : {};
  } catch {
    return {};
  }
}

const ORDER = 'kqrbnp';

function side(board: string, upper: boolean) {
  const pieces = [...board].filter((c) => /[a-z]/i.test(c) && (c === c.toUpperCase()) === upper);
  return pieces
    .map((c) => c.toLowerCase())
    .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    .join('')
    .toUpperCase();
}

/**
 * Whether Stockfish probes the tablebases at this root: it does not with castling rights, nor
 * without the material's table (e.g. after a partial download).
 */
export function syzygyCovers(path: string, fen: string): boolean {
  const [board = '', , castling = '-'] = fen.split(' ');
  if (castling !== '-') return false;
  const white = side(board, true);
  const black = side(board, false);
  if (white === 'K' && black === 'K') return true;
  return [`${white}v${black}`, `${black}v${white}`].some((name) =>
    existsSync(join(path, `${name}.rtbw`)),
  );
}
