import { useIsFetching, useQueryClient } from '@tanstack/react-query';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { Suspense, useEffect, useState } from 'react';
import { lazyNamed } from '../lazyNamed.js';

const MicButton = lazyNamed(() => import('./MicButton.js'), 'MicButton');
const QUIET_MS = 300;
// Polling screens (import, analysis) may never go quiet.
const MAX_WAIT_MS = 5000;

/** Loads the microphone once the first screen and its data are in, so they get the line first. */
export function LazyMicButton() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const fetching = useIsFetching();
  const opening = useRouterState({ select: (s) => s.status === 'pending' });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const cap = setTimeout(() => setReady(true), MAX_WAIT_MS);
    return () => clearTimeout(cap);
  }, []);

  useEffect(() => {
    if (ready) return;
    // Read when the timer fires: the screen's queries start in effects after this render.
    const timer = setTimeout(() => {
      if (queryClient.isFetching() === 0 && router.state.status !== 'pending') setReady(true);
    }, QUIET_MS);
    return () => clearTimeout(timer);
  }, [ready, fetching, opening, queryClient, router]);

  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <MicButton />
    </Suspense>
  );
}
