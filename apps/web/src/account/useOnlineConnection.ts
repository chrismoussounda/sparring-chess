import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { disconnectOnline, fetchOnlinePlayers, startOnlineConnection, syncOnline } from './api.js';
import { KEY, onlineConnectionQuery, refreshOthers, type View } from './onlineConnection.js';

/** The website account of the desktop app; `connection` is null on the website itself. */
export function useOnlineConnection() {
  const client = useQueryClient();
  const [signIn, setSignIn] = useState<string | null>(null);
  const query = useQuery(onlineConnectionQuery(client));
  const connect = useMutation({
    mutationFn: startOnlineConnection,
    networkMode: 'always',
    onSuccess: ({ url }) => {
      client.setQueryData<View>(KEY, (view) => view && { ...view, pending: true });
      setSignIn(url);
      window.open(url, '_blank', 'noopener');
    },
  });
  const disconnect = useMutation({
    mutationFn: disconnectOnline,
    networkMode: 'always',
    onSuccess: () => {
      client.setQueryData<View>(
        KEY,
        (view) => view && { ...view, connected: false, ready: false, name: null, pending: false },
      );
      refreshOthers(client);
    },
  });
  const sync = useMutation({
    mutationFn: syncOnline,
    networkMode: 'always',
    onSuccess: () =>
      client.setQueryData<View>(
        KEY,
        (view) => view && { ...view, sync: { ...view.sync, state: 'running', rows: 0 } },
      ),
  });
  const connection = query.data;
  return {
    /** Undefined until known. */
    connection: query.isError ? null : connection,
    /** The website's sign-in page, for a link: a webview may refuse to open it by script. */
    signIn: connection?.pending ? signIn : null,
    connect: () => connect.mutate(),
    disconnect: () => disconnect.mutate(),
    sync: () => sync.mutate(),
    busy: connect.isPending || disconnect.isPending || sync.isPending,
    failed: connect.isError || disconnect.isError || sync.isError,
  };
}

export const useOnlinePlayers = () =>
  useQuery({
    queryKey: ['onlinePlayers'],
    queryFn: fetchOnlinePlayers,
    networkMode: 'always',
    gcTime: 0,
  });
