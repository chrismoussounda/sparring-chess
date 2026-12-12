import { useQuery } from '@tanstack/react-query';
import { useDevice } from '../players/device.js';
import { cachedVisionView, keepVisionView } from '../learn/offline.js';
import { flushLearnOutbox } from '../learn/outbox.js';
import { fetchVision } from './api.js';

export function useVision() {
  const handle = useDevice()?.username;
  const query = useQuery({
    queryKey: ['vision', handle],
    queryFn: async () => {
      await flushLearnOutbox();
      return keepVisionView(handle!, await fetchVision());
    },
    enabled: !!handle,
    initialData: () => (handle ? cachedVisionView(handle) : undefined),
    initialDataUpdatedAt: 0,
  });
  const view = query.data ?? null;
  return { handle, view, failed: query.isError && !view, retry: () => void query.refetch() };
}
