import { Suspense } from 'react';
import { lazyNamed } from '../lazyNamed.js';

const MicButton = lazyNamed(() => import('./MicButton.js'), 'MicButton');

export function LazyMicButton() {
  return (
    <Suspense fallback={null}>
      <MicButton />
    </Suspense>
  );
}
