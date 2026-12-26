import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LichessConnectionView } from '@sparring/shared';
import { useState } from 'react';
import { useDevice } from '../players/device.js';
import { disconnectLichess, startLichessConnection } from './api.js';
import { lichessConnectionQuery, watchSignIn } from './lichessConnectionQuery.js';

/** The Lichess account of the desktop app; `available` is false on the website. */
export function useLichessConnection() {
  const client = useQueryClient();
  const [signIn, setSignIn] = useState<string | null>(null);
  const device = useDevice();
  const connection = lichessConnectionQuery(client);
  const query = useQuery(connection);
  const connect = useMutation({
    mutationFn: startLichessConnection,
    networkMode: 'always',
    onSuccess: ({ url }) => {
      watchSignIn(client);
      setSignIn(url);
      window.open(url, '_blank', 'noopener');
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectLichess,
    networkMode: 'always',
    onSuccess: () =>
      client.setQueryData<LichessConnectionView>(connection.queryKey, {
        username: null,
        pending: false,
      }),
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
