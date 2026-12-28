import type { AppConnectionView, AppConnectRequest } from '@sparring/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authorizeApp, disconnectApp, fetchAppConnections } from './api.js';

const KEY = ['appConnections'];

/** The computers whose desktop app is connected to the signed-in account. */
export function useAppConnections() {
  const client = useQueryClient();
  const { data } = useQuery({ queryKey: KEY, queryFn: fetchAppConnections });
  const disconnect = useMutation({
    mutationFn: disconnectApp,
    onSuccess: (_, id) =>
      client.setQueryData<AppConnectionView[]>(KEY, (list) => list?.filter((c) => c.id !== id)),
  });
  return { connections: data ?? [], disconnect };
}

/** Accepts the app's request, then hands the browser back to the app waiting on this computer. */
export const useAuthorizeApp = () =>
  useMutation({
    mutationFn: (request: AppConnectRequest) => authorizeApp(request),
    onSuccess: ({ redirect }) => window.location.assign(redirect),
  });
