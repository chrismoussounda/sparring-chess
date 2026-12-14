import { readStorage, writeStorage } from '../storage.js';
import type { TrapOutcome, TrapSide } from './trap.js';

export type TrapResult = Exclude<TrapOutcome, 'playing'>;
export type TrapProgress = Record<string, Partial<Record<TrapSide, TrapResult>>>;

const STORAGE_KEY = 'sparring.traps';
const RESULTS: readonly TrapResult[] = ['done', 'avoided', 'fell'];

export function parseTrapProgress(raw: string | null): TrapProgress {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return {};
    const progress: TrapProgress = {};
    for (const [id, sides] of Object.entries(saved)) {
      if (!sides || typeof sides !== 'object') continue;
      const entry: Partial<Record<TrapSide, TrapResult>> = {};
      for (const side of ['set', 'avoid'] as const) {
        const result = (sides as Record<string, unknown>)[side];
        if (RESULTS.includes(result as TrapResult)) entry[side] = result as TrapResult;
      }
      progress[id] = entry;
    }
    return progress;
  } catch {
    return {};
  }
}

export const readTrapProgress = () => parseTrapProgress(readStorage(STORAGE_KEY));

export function saveTrapResult(id: string, side: TrapSide, result: TrapResult) {
  const progress = readTrapProgress();
  progress[id] = { ...progress[id], [side]: result };
  writeStorage(STORAGE_KEY, JSON.stringify(progress));
}
