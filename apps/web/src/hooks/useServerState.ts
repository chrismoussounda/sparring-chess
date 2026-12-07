import { useEffect, useState } from 'react';
import { fetchHealth } from '../api.js';

export type ServerState = 'checking' | 'ok' | 'degraded' | 'offline';

export function useServerState(): ServerState {
  const [state, setState] = useState<ServerState>('checking');
  useEffect(() => {
    const controller = new AbortController();
    fetchHealth(controller.signal)
      .then((health) => setState(health.status))
      .catch(() => {
        if (!controller.signal.aborted) setState('offline');
      });
    return () => controller.abort();
  }, []);
  return state;
}
