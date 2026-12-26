import type { LichessConnectionView } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { disconnectLichess, fetchLichessConnection, startLichessConnection } from './api.js';

const KEY = ['lichessConnection'] as const;
const POLL_MS = 2000;
const EXPLORER_KEYS = [['coverage'], ['game-book'], ['fix-lines']];

/** Answers read while no account was connected miss what the explorer now gives. */
async function readConnection(client: QueryClient) {
  const before = client.getQueryData<LichessConnectionView | null>(KEY);
  const view = await fetchLichessConnection();
  if (before && view?.username && view.username !== before.username) {
    for (const queryKey of EXPLORER_KEYS) void client.resetQueries({ queryKey });
  }
  return view;
}

/** The Lichess account of the desktop app; `available` is false on the website. */
export function useLichessConnection() {
  const client = useQueryClient();
  const [signIn, setSignIn] = useState<string | null>(null);
  const device = useDevice();
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => readConnection(client),
    // The API is on this computer: it answers offline too.
    networkMode: 'always',
    // The sign-in finishes in the system browser: only asking again shows it here.
    refetchInterval: (q) => (q.state.data?.pending ? POLL_MS : false),
  });
  const connect = useMutation({
    mutationFn: startLichessConnection,
    networkMode: 'always',
    onSuccess: ({ url }) => {
      client.setQueryData<LichessConnectionView>(KEY, { username: null, pending: true });
      setSignIn(url);
      window.open(url, '_blank', 'noopener');
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectLichess,
    networkMode: 'always',
    onSuccess: () =>
      client.setQueryData<LichessConnectionView>(KEY, { username: null, pending: false }),
  });
  const username = query.data?.username ?? null;
  const waiting = !username && !!query.data?.pending;
  return {
    // Connecting asks for the device's player; an account it left connected can still be removed.
    available: !!query.data && (!!device || !!username),
    username,
    waiting,
    /** Lichess's sign-in page, for a link: a webview may refuse to open it by script. */
    signIn: waiting ? signIn : null,
    connect: () => connect.mutate(),
    disconnect: () => disconnect.mutate(),
    busy: connect.isPending || disconnect.isPending,
    failed: connect.isError || disconnect.isError,
  };
}
