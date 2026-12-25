import type { LichessConnectionView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { disconnectLichess, fetchLichessConnection, startLichessConnection } from './api.js';

const KEY = ['lichessConnection'] as const;
const POLL_MS = 2000;

/** The Lichess account of the desktop app; `available` is false on the website. */
export function useLichessConnection() {
  const client = useQueryClient();
  const [waiting, setWaiting] = useState(false);
  const [signIn, setSignIn] = useState<string | null>(null);
  const device = useDevice();
  const query = useQuery({
    queryKey: KEY,
    queryFn: fetchLichessConnection,
    // The sign-in finishes in the system browser: only asking again shows it here.
    refetchInterval: (q) => (waiting && !q.state.data?.username ? POLL_MS : false),
  });
  const connect = useMutation({
    mutationFn: startLichessConnection,
    onSuccess: ({ url }) => {
      setWaiting(true);
      setSignIn(url);
      window.open(url, '_blank', 'noopener');
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectLichess,
    onSuccess: () => {
      setWaiting(false);
      client.setQueryData<LichessConnectionView>(KEY, { username: null });
    },
  });
  const username = query.data?.username ?? null;
  return {
    // Connecting asks for the device's player, like every other change made from this device.
    available: !!query.data && !!device,
    username,
    waiting: waiting && !username,
    /** Lichess's sign-in page, for a link: a webview may refuse to open it by script. */
    signIn: waiting && !username ? signIn : null,
    connect: () => connect.mutate(),
    disconnect: () => disconnect.mutate(),
    busy: connect.isPending || disconnect.isPending,
    failed: connect.isError || disconnect.isError,
  };
}
