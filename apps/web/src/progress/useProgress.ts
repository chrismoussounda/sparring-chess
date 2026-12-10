import { useQuery } from '@tanstack/react-query';
import { usePlayer } from '../players/usePlayer.js';
import { fetchProgress } from './api.js';

const POLL_MS = 5000;

/** Follows the analysis: the progress is fetched again each time more games are analysed. */
export function useProgress(handle: string) {
  const player = usePlayer(handle, POLL_MS);
  const analysed = player.data?.games.analysed;
  return useQuery({
    queryKey: ['progress', handle, analysed],
    queryFn: () => fetchProgress(handle),
    enabled: !player.isPending,
    placeholderData: (previous) => previous,
  });
}
