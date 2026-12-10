import type { PlayedMove } from '@sparring/shared';
import { useSyncExternalStore } from 'react';

export interface PreviewedMove {
  id: string;
  move: PlayedMove;
}

// Long enough to go from one quoted move to the next without the board jumping back in between.
const HIDE_DELAY_MS = 180;

let shown: PreviewedMove | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function onOutside(e: PointerEvent) {
  if (!(e.target as Element).closest('[data-move-preview]')) set(null);
}

function set(next: PreviewedMove | null) {
  clearTimeout(timer);
  if (shown === next) return;
  shown = next;
  // Chessground swallows the touch that would blur the quoted move, and a previewed board is locked.
  if (next) globalThis.document?.addEventListener('pointerdown', onOutside, true);
  else globalThis.document?.removeEventListener('pointerdown', onOutside, true);
  for (const listener of listeners) listener();
}

export const previewedMove = () => shown;

export const showPreview = (id: string, move: PlayedMove) => set({ id, move });

/** Hides the preview of `id`, or whichever is shown, unless another one follows at once. */
export function hidePreview(id?: string) {
  if (!shown || (id !== undefined && shown.id !== id)) return;
  clearTimeout(timer);
  timer = setTimeout(() => set(null), HIDE_DELAY_MS);
}

export const clearPreview = () => set(null);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The quoted move the player points at, which the board of the screen shows. */
export const usePreviewedMove = () => useSyncExternalStore(subscribe, previewedMove);
