import type { EngineLine, KeyValueStore } from '@sparring/coach';
import { positionKey } from '@sparring/shared';
import type { LineEngine } from './gameCoach.js';

const CACHE_SECONDS = 30 * 24 * 3600;

/**
 * The first answer for a position, kept: a pooled engine can give another line on the next call,
 * and every new line costs a new coach explanation.
 */
export function cachedLines(engine: LineEngine, cache: KeyValueStore, tag: string): LineEngine {
  return {
    async lines(fen, multiPv) {
      const key = `engine:lines:${tag}:${multiPv}:${positionKey(fen)}`;
      const hit = await cache.get(key);
      if (hit) return JSON.parse(hit) as EngineLine[];
      const lines = await engine.lines(fen, multiPv);
      if (lines.length > 0) await cache.set(key, JSON.stringify(lines), 'EX', CACHE_SECONDS);
      return lines;
    },
  };
}
