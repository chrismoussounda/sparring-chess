import { useQuery } from '@tanstack/react-query';
import { useDevice } from './device.js';
import { fetchPlayer } from './api.js';

export const usePlayer = (handle: string | null | undefined) =>
  useQuery({
    queryKey: ['player', handle],
    queryFn: () => fetchPlayer(handle!),
    enabled: !!handle,
  });

export const useIsNewPlayer = () => usePlayer(useDevice()?.username).data?.level === 'new';
