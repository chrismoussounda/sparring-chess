import { useQuery } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { queryClient } from '../queryClient.js';
import { reloadPlan } from '../training/usePlan.js';
import { fetchPlayer, syncPlayer } from './api.js';
import { mayStartAutoSync, shouldAutoSync } from './autoSync.js';

const POLL_MS = 3000;
const GIVE_UP_MS = 2 * 60 * 1000;

/**
 * The last automatic sync per player and tab, kept outside React so going back to Home does not
 * start another: the sync time it replaces, when it started and when the wait ends.
 */
const runs = new Map<string, { before: string | null; started: number; until: number }>();

const listeners = new Set<() => void>();
let version = 0;
const notify = () => {
  version += 1;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const waiting = (handle: string) => Date.now() < (runs.get(handle)?.until ?? 0);

/**
 * Opening Home asks the server for new games when the last sync is old. The worker sets
 * `lastSyncAt` when it is done, before analysing, so the wait ends on that change.
 */
export function useAutoSync(handle: string) {
  useSyncExternalStore(subscribe, () => version);
  const checking = waiting(handle);
  const query = useQuery({
    queryKey: ['player', handle],
    queryFn: () => fetchPlayer(handle),
    refetchInterval: checking ? POLL_MS : false,
  });
  const player = query.data;
  // A stale cached player can hold an old sync time: the refetch would replace it and end the wait early.
  const fresh = query.isFetchedAfterMount || !query.isStale;

  useEffect(() => {
    const now = Date.now();
    if (!mayStartAutoSync(runs.get(handle), now)) return;
    if (!fresh || !player || !shouldAutoSync(player, new Date(now))) return;
    const run = { before: player.lastSyncAt, started: now, until: now + GIVE_UP_MS };
    runs.set(handle, run);
    notify();
    syncPlayer(handle).catch(() => {
      run.until = 0;
      notify();
    });
  }, [fresh, handle, player]);

  useEffect(() => {
    const run = runs.get(handle);
    if (!checking || !run) return;
    if (player && player.lastSyncAt !== run.before) {
      run.until = 0;
      notify();
      void reloadPlan();
      for (const key of ['progress', 'profile', 'games'])
        void queryClient.invalidateQueries({ queryKey: [key, handle] });
      return;
    }
    const timer = setTimeout(notify, run.until - Date.now());
    return () => clearTimeout(timer);
  }, [checking, handle, player]);

  const linked = Boolean(player?.canEdit && (player.chesscomUsername ?? player.lichessUsername));
  return { checking, lastSyncAt: linked ? (player?.lastSyncAt ?? null) : null };
}
