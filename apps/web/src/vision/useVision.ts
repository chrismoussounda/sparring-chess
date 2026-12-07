import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../players/device.js';
import { fetchVision } from './api.js';

export function useVision() {
  const handle = useDevice()?.username;
  const query = useQuery({
    queryKey: ['vision', handle],
    queryFn: fetchVision,
    enabled: !!handle,
  });
  return { handle, view: query.data ?? null, failed: query.isError };
}
