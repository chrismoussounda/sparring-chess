import { APP_VERSION } from '@sparring/shared';
import { useRouterState } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useBoardScreen } from '../components/boardMode.js';
import { isCalmPath } from './calmPath.js';
import { isDesktopApp } from './desktopUpdate.js';
import { useSeenVersion } from './seen.js';

// The banner sits outside every page: a chunk that fails to load must not take the app down.
const WhatsNewBanner = lazy(() =>
  import('./WhatsNewBanner.js').then(
    ({ WhatsNewBanner }) => ({ default: WhatsNewBanner }),
    () => ({ default: () => null }),
  ),
);

/** Loads the news only where there may be some to show. */
export function WhatsNew() {
  const calm = useRouterState({ select: (s) => isCalmPath(s.location.pathname) });
  const board = useBoardScreen();
  const seen = useSeenVersion();
  if (!calm || board || (seen === APP_VERSION && !isDesktopApp())) return null;
  return (
    <Suspense fallback={null}>
      <WhatsNewBanner />
    </Suspense>
  );
}
