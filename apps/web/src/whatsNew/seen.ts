import { APP_VERSION } from '@sparring/shared';
import { useSyncExternalStore } from 'react';
import { getDevice } from '../players/device.js';
import { readStorage, writeStorage } from '../storage.js';

const STORAGE_KEY = 'sparring.seenVersion';
/** For players who came before the seen version was kept. */
const FIRST_VERSION = '0.1.0';

/** The version whose news the player last saw. All of it is old news to a new visitor. */
export function startingVersion(saved: string | null, hasPlayer: boolean): string {
  if (saved && /^\d+\.\d+\.\d+$/.test(saved)) return saved;
  return hasPlayer ? FIRST_VERSION : APP_VERSION;
}

const listeners = new Set<() => void>();
const saved = readStorage(STORAGE_KEY);
let current = startingVersion(saved, getDevice() !== null);
if (current !== saved) writeStorage(STORAGE_KEY, current);

export function markSeen() {
  current = APP_VERSION;
  writeStorage(STORAGE_KEY, current);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const useSeenVersion = () => useSyncExternalStore(subscribe, () => current);
