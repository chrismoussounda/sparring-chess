import type { LessonUnit } from '@sparring/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchLearn } from './api.js';
import { cachedLearnView, keepLearnView } from './offline.js';
import { flushLearnOutbox } from './outbox.js';
import { focusUnit } from './path.js';

export function useLearn() {
  const handle = useDevice()?.username;
  const query = useQuery({
    queryKey: ['learn', handle],
    queryFn: async () => {
      // Runs finished offline go first, so the path that comes back has them.
      await flushLearnOutbox();
      return keepLearnView(handle!, await fetchLearn());
    },
    enabled: !!handle,
    // Offline, the last path seen stands in until the server answers.
    initialData: () => (handle ? cachedLearnView(handle) : undefined),
    initialDataUpdatedAt: 0,
  });
  const [chosen, setChosen] = useState<LessonUnit | null>(null);
  const view = query.data ?? null;
  return {
    handle,
    view,
    // A failed background reload keeps the cached path, and the lesson running on it.
    failed: query.isError && !view,
    retry: () => void query.refetch(),
    selected: chosen ?? (view ? focusUnit(view) : null),
    select: setChosen,
  };
}
