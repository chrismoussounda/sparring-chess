import { useSyncExternalStore } from 'react';
import { readStorage, removeStorage, writeStorage } from '../storage.js';

/**
 * The player this device acts for. The token is the one it got when it created the player; a
 * device that only signed in to the account owning the player has none.
 */
export interface Device {
  username: string;
  token: string | null;
}

const STORAGE_KEY = 'sparring.device';
const listeners = new Set<() => void>();

export function parseDevice(raw: string | null): Device | null {
  try {
    const saved: unknown = JSON.parse(raw ?? 'null');
    if (!saved || typeof saved !== 'object') return null;
    const { username, token } = saved as Record<string, unknown>;
    if (typeof username !== 'string') return null;
    return typeof token === 'string' || token === null ? { username, token } : null;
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

export function subscribeDevice(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDevice(): Device | null {
  return useSyncExternalStore(subscribeDevice, getDevice);
}

/** Names the player for an account that owns several, and proves the device's own claim. */
export function authHeaders(device = current): Record<string, string> {
  if (!device) return {};
  return {
    'x-sparring-player': device.username,
    ...(device.token && { authorization: `Bearer ${device.token}` }),
  };
}
