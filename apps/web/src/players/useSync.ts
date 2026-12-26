import type { PlayerView } from '@sparring/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchPlayer, syncPlayer } from './api.js';

const POLL_MS = 2000;
const GIVE_UP_MS = 2 * 60 * 1000;

/** Asks for new games, or older ones, and follows the player until the worker has looked. */
export function useSync(player: PlayerView) {
  const [asked, setAsked] = useState<{ before: string | null } | null>(null);
  const sync = useMutation({
    mutationFn: (older: boolean) => syncPlayer(player.handle, older),
    onSuccess: () => setAsked({ before: player.lastSyncAt }),
  });
  const waiting = asked !== null && asked.before === player.lastSyncAt;
  useQuery({
    queryKey: ['player', player.handle],
    queryFn: () => fetchPlayer(player.handle),
    refetchInterval: waiting ? POLL_MS : false,
  });
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setAsked(null), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  return {
    start: (older = false) => sync.mutate(older),
    busy: sync.isPending || waiting || player.imports.some((i) => i.status === 'running'),
    failed: sync.isError,
  };
}
