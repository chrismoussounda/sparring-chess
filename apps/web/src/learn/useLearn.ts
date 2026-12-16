import type { LessonUnit } from '@sparring/shared';
import { type QueryClient, queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useMemo, useState } from 'react';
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

const OPEN_WAIT_MS = 3000;
const wait = (ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms));

/** Fetches the path ahead, then gives the lesson it suggests from that request, not from an older copy. */
export function nextLessonLoader(queryClient: QueryClient, handle: string) {
  let preparedAt: number | null = null;
  const nextId = async (staleTime: (updatedAt: number) => number) =>
    (
      await queryClient
        .fetchQuery({
          ...learnQuery(handle),
          staleTime: (query) => staleTime(query.state.dataUpdatedAt),
        })
        .catch(() => null)
    )?.next ?? null;
  return {
    prepare: () => {
      preparedAt = Date.now();
      return nextId(() => 0);
    },
    // Data older than prepare (the offline copy has time 0) is stale, so this joins prepare's request.
    next: () =>
      nextId((updatedAt) => (preparedAt === null || updatedAt >= preparedAt ? Infinity : 0)),
  };
}

/** Loads the path and the suggested lesson's page ahead, and opens that lesson (else the path). */
export function useNextLesson(handle: string) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigate = useNavigate();
  const loader = useMemo(() => nextLessonLoader(queryClient, handle), [queryClient, handle]);
  const prepare = useCallback(async () => {
    const id = await loader.prepare();
    if (id) void router.preloadRoute({ to: '/learn/$id', params: { id } }).catch(() => {});
  }, [loader, router]);
  const [opening, setOpening] = useState(false);
  const open = useCallback(async () => {
    setOpening(true);
    try {
      // A slow line gets the path page instead.
      const id = await Promise.race([loader.next(), wait(OPEN_WAIT_MS)]);
      await navigate(id ? { to: '/learn/$id', params: { id } } : { to: '/learn' });
    } finally {
      setOpening(false);
    }
  }, [navigate, loader]);
  return { prepare, open, opening };
}
