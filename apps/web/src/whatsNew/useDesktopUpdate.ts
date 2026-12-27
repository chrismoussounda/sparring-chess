import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { desktopUpdate, isDesktopApp, UPDATE_READY_EVENT } from './desktopUpdate.js';

const KEY = ['desktopUpdate'];

/** The update the desktop app has downloaded; always null on the website. */
export function useDesktopUpdate() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });
  // The app itself answers, with or without a connection.
  const networkMode = 'always';
  const { data } = useQuery({
    queryKey: KEY,
    queryFn: desktopUpdate.ready,
    enabled: isDesktopApp(),
    staleTime: Infinity,
    // The event may have come while no page was listening.
    refetchOnMount: 'always',
    networkMode,
  });

  useEffect(() => {
    const onReady = () => void queryClient.invalidateQueries({ queryKey: KEY });
    window.addEventListener(UPDATE_READY_EVENT, onReady);
    return () => window.removeEventListener(UPDATE_READY_EVENT, onReady);
  }, [queryClient]);

  const install = useMutation({ mutationFn: desktopUpdate.install, networkMode, onError: refresh });
  const installOnExit = useMutation({
    mutationFn: desktopUpdate.installOnExit,
    networkMode,
    onSuccess: refresh,
  });
  return { update: data ?? null, install, installOnExit };
}
