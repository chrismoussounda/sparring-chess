import type { AdaptiveRepo, PlacementRepo } from '@sparring/db';
import {
  newAdaptiveLevel,
  nextAdaptiveLevel,
  type AdaptiveLevel,
  type PlacementResult,
} from '@sparring/shared';

export interface AdaptiveDeps {
  repo: AdaptiveRepo;
  placements: Pick<PlacementRepo, 'last'>;
}

const startLevel = async ({ placements }: AdaptiveDeps, playerId: string) => {
  const last = await placements.last(playerId);
  return newAdaptiveLevel((last?.result as PlacementResult | undefined)?.engineRating);
};

export async function currentLevel(deps: AdaptiveDeps, playerId: string): Promise<AdaptiveLevel> {
  return (await deps.repo.get(playerId)) ?? startLevel(deps, playerId);
}

export async function recordResult(
  deps: AdaptiveDeps,
  playerId: string,
  result: 'win' | 'draw' | 'loss',
) {
  const start = (await deps.repo.get(playerId)) ? null : await startLevel(deps, playerId);
  return deps.repo.update(playerId, (current) =>
    nextAdaptiveLevel(current ?? start ?? newAdaptiveLevel(), result),
  );
}

export const setLevel = (deps: AdaptiveDeps, playerId: string, rating: number) =>
  deps.repo.update(playerId, (current) => ({
    ...(current ?? newAdaptiveLevel()),
    rating: newAdaptiveLevel(rating).rating,
    streak: 0,
  }));
