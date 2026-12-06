import { useQuery } from '@tanstack/react-query';
import { fetchPlayer } from './api.js';

export const usePlayer = (handle: string | null | undefined) =>
  useQuery({
    queryKey: ['player', handle],
    queryFn: () => fetchPlayer(handle!),
    enabled: !!handle,
  });
