import type { AdaptiveRepo, AdaptiveRow, PlacementRepo, PlacementRow } from '@sparring/db';
import type { AdaptiveDeps } from './level.js';

/** Levels and placements in memory, for route tests. */
export function memoryAdaptive(placed: Record<string, number> = {}) {
  const levels = new Map<string, AdaptiveRow>();
  const repo: AdaptiveRepo = {
    get: async (playerId) => levels.get(playerId) ?? null,
    async update(playerId, change) {
      const previous = levels.get(playerId) ?? null;
      const level = change(previous);
      levels.set(playerId, level);
      return { previous, level };
    },
  };
  const placements: Pick<PlacementRepo, 'last'> = {
    last: async (playerId) =>
      playerId in placed
        ? ({ result: { engineRating: placed[playerId] } } as unknown as PlacementRow)
        : null,
  };
  const deps: AdaptiveDeps = { repo, placements };
  return { deps, levels };
}
