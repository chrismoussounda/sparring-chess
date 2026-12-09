import type { ReadinessDismissal, ReadinessResponse } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { usePlayer } from '../players/usePlayer.js';
import { readStorage, writeStorage } from '../storage.js';
import { fetchReadiness } from './api.js';

const key = (handle: string) => `sparring.readiness.${handle}`;

export function readDismissal(handle: string): ReadinessDismissal | null {
  try {
    const value = JSON.parse(readStorage(key(handle)) ?? 'null') as unknown;
    if (
      value &&
      typeof value === 'object' &&
      typeof (value as ReadinessDismissal).solid === 'number' &&
      typeof (value as ReadinessDismissal).games === 'number'
    ) {
      return value as ReadinessDismissal;
    }
  } catch {
    // A broken entry counts as never dismissed.
  }
  return null;
}

export const dismissReadiness = (handle: string, readiness: ReadinessResponse) =>
  writeStorage(key(handle), JSON.stringify({ solid: readiness.solid, games: readiness.games }));

/** Only new players with no chess.com or Lichess account linked yet are asked. */
export function useReadiness(handle: string | null | undefined) {
  const player = usePlayer(handle).data;
  const asked =
    !!player && player.level === 'new' && !player.chesscomUsername && !player.lichessUsername;
  return useQuery({
    queryKey: ['readiness', handle],
    queryFn: () => fetchReadiness(handle!),
    enabled: asked,
  });
}
