import type { EndgamesView } from '@sparring/shared';
import { useEffect, useState } from 'react';
import { useDevice } from '../players/device.js';
import { fetchEndgames } from './api.js';

/** The trainers keep this page mounted, so the state is fetched again for each thing shown. */
export function useEndgames(shown: string) {
  const device = useDevice();
  const [view, setView] = useState<EndgamesView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!device) return;
    let active = true;
    fetchEndgames().then(
      (data) => active && setView(data),
      () => active && setFailed(true),
    );
    return () => {
      active = false;
    };
  }, [device, shown]);
  return { view, failed, signedIn: !!device };
}
