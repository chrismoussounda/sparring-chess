import { useQuery } from '@tanstack/react-query';
import { useDevice } from './device.js';
import { fetchPlayer } from './api.js';
import { isBusy } from './busy.js';

/** With `pollMs`, the player is fetched again while its games are imported or analysed. */
export const usePlayer = (handle: string | null | undefined, pollMs?: number) =>
  useQuery({
    queryKey: ['player', handle],
    queryFn: () => fetchPlayer(handle!),
    enabled: !!handle,
    refetchInterval: (query) =>
      pollMs && query.state.data && isBusy(query.state.data) ? pollMs : false,
  });

export const useIsNewPlayer = () => usePlayer(useDevice()?.username).data?.level === 'new';
