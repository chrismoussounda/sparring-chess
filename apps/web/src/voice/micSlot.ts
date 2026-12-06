import { useSyncExternalStore } from 'react';

let slot: HTMLElement | null = null;
const listeners = new Set<() => void>();

/** Ref callback for a phone action bar that holds the microphone instead of letting it float. */
export function setMicSlot(el: HTMLElement | null) {
  if (el === slot) return;
  slot = el;
  for (const listener of listeners) listener();
}

export function useMicSlot(): HTMLElement | null {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => slot,
  );
}
