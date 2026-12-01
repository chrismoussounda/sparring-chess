import { useSyncExternalStore } from 'react';
import { readStorage, removeStorage, writeStorage } from '../storage.js';

/** The player this device created; only the token lets it change that player's data. */
export interface Device {
  username: string;
  token: string;
}

const STORAGE_KEY = 'sparring.device';
const listeners = new Set<() => void>();

export function parseDevice(raw: string | null): Device | null {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return null;
    const { username, token } = saved as Record<string, unknown>;
    return typeof username === 'string' && typeof token === 'string' ? { username, token } : null;
  } catch {
    return null;
  }
}

let current = parseDevice(readStorage(STORAGE_KEY));

export function getDevice(): Device | null {
  return current;
}

export function setDevice(device: Device | null) {
  current = device;
  if (device) writeStorage(STORAGE_KEY, JSON.stringify(device));
  else removeStorage(STORAGE_KEY);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDevice(): Device | null {
  return useSyncExternalStore(subscribe, getDevice);
}
