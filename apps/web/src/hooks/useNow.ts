import { useEffect, useState } from 'react';

/** `performance.now()`, refreshed every 100 ms while enabled. */
export function useNow(enabled: boolean) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(performance.now());
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [enabled]);
  return now;
}
