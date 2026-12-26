import { useSyncExternalStore } from 'react';

/** A place that holds the microphone instead of letting it float: a ref callback and its reader. */
function createSlot() {
  let slot: HTMLElement | null = null;
  const listeners = new Set<() => void>();
  const subscribe = (onChange: () => void) => {
    listeners.add(onChange);
    return () => listeners.delete(onChange);
  };
  const set = (el: HTMLElement | null) => {
    if (el === slot) return;
    slot = el;
    for (const listener of listeners) listener();
  };
  return { set, use: () => useSyncExternalStore(subscribe, () => slot) };
}

const phoneBar = createSlot();
const underBoard = createSlot();

export const setMicSlot = phoneBar.set;
export const useMicSlot = phoneBar.use;
export const setDesktopMicSlot = underBoard.set;
export const useDesktopMicSlot = underBoard.use;
