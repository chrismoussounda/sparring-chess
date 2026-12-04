import { lazy, Suspense } from 'react';

const MicButton = lazy(() => import('./MicButton.js').then((m) => ({ default: m.MicButton })));

export function LazyMicButton() {
  return (
    <Suspense fallback={null}>
      <MicButton />
    </Suspense>
  );
}
