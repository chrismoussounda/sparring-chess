import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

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
