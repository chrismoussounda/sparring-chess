import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

export type Ask = (question: string) => void;

// "Ask the coach" fields in mount order; the newest takes questions said to the floating mic.
let askers: { id: number; ask: Ask }[] = [];
let nextId = 1;
// The floating mic listens for questions; a field's own mic button goes through it.
let listenFor: ((ask: Ask) => void) | null = null;
let state = { canListen: false, listening: null as Ask | null };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function set(next: Partial<typeof state>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

export function activeAsker(): Ask | null {
  return askers.at(-1)?.ask ?? null;
}

/**
 * Offers a field to spoken questions while `ask` is set (not while it is busy or disabled).
 * Returns the field's own stable `Ask`, to pass to `listenForQuestion`.
 */
export function useAsker(ask: Ask | null): Ask {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });
  const [stable] = useState<Ask>(() => (question: string) => latest.current?.(question));
  const on = !!ask;
  useEffect(() => {
    if (!on) return;
    const id = nextId++;
    askers.push({ id, ask: stable });
    return () => {
      askers = askers.filter((entry) => entry.id !== id);
    };
  }, [on, stable]);
  return stable;
}

/** Called by the floating mic: how to start listening for a question, or null when it cannot. */
export function setQuestionListener(listen: ((ask: Ask) => void) | null) {
  listenFor = listen;
  set({ canListen: !!listen });
}

/** Called by the floating mic: which field the current question session is for. */
export function setListeningForQuestion(ask: Ask | null) {
  if (state.listening !== ask) set({ listening: ask });
}

export function listenForQuestion(ask: Ask) {
  listenFor?.(ask);
}

export function useQuestionVoice() {
  return useSyncExternalStore(subscribe, () => state);
}
