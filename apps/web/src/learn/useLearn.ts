import type { LessonUnit } from '@sparring/shared';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchLearn } from './api.js';
import { cachedLearnView, keepLearnView } from './offline.js';
import { flushLearnOutbox } from './outbox.js';
import { focusUnit } from './path.js';

export const learnQuery = (handle: string | undefined) =>
  queryOptions({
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

export function useLearn() {
  const handle = useDevice()?.username;
  const query = useQuery(learnQuery(handle));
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

/** Loads the path and the suggested lesson's page ahead, and opens that lesson (else the path). */
export function useNextLesson(handle: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const nextId = useCallback(
    async (staleTime: number) =>
      (await queryClient.fetchQuery({ ...learnQuery(handle), staleTime }).catch(() => null))
        ?.next ?? null,
    [queryClient, handle],
  );
  const prepare = useCallback(async () => {
    const id = await nextId(0);
    if (id) void router.preloadRoute({ to: '/learn/$id', params: { id } }).catch(() => {});
  }, [router, nextId]);
  const open = useCallback(async () => {
    // Takes what prepare fetched, or joins its request while it is still running.
    const id = await nextId(Infinity);
    await navigate(id ? { to: '/learn/$id', params: { id } } : { to: '/learn' });
  }, [navigate, nextId]);
  return { prepare, open };
}
