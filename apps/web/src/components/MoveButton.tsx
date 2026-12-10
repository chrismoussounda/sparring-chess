import type { PlayedMove } from '@sparring/shared';
import { useEffect, useId, useRef } from 'react';
import { hidePreview, previewedMove, showPreview } from '../game/movePreview.js';

interface MoveButtonProps {
  move: PlayedMove;
  label: string;
  active?: boolean;
  /** Plays the line on the board. Without it the move only shows its position. */
  onPlay?: () => void;
  describedBy?: string;
}

/**
 * A quoted move: hover or focus shows the position after it on the board, a click or Enter plays
 * the line. A first tap only shows the position, since a touch screen cannot hover.
 */
export function MoveButton({ move, label, active = false, onPlay, describedBy }: MoveButtonProps) {
  const id = useId();
  const pointer = useRef<string | null>(null);
  const show = () => showPreview(id, move);
  useEffect(() => () => hidePreview(id), [id]);

  return (
    <button
      type="button"
      data-move-preview
      aria-current={active ? 'step' : undefined}
      aria-describedby={describedBy}
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') show();
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') hidePreview(id);
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) show();
      }}
      onBlur={() => hidePreview(id)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') hidePreview(id);
      }}
      onClick={() => {
        const touch = pointer.current === 'touch' || pointer.current === 'pen';
        pointer.current = null;
        const alreadyShown = previewedMove()?.id === id;
        if (!onPlay || (touch && !alreadyShown)) {
          if (touch && alreadyShown) hidePreview(id);
          else show();
          return;
        }
        hidePreview(id);
        onPlay();
      }}
      className="-mx-0.5 whitespace-nowrap rounded px-0.5 underline decoration-dotted underline-offset-2 hover:bg-soft aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink aria-[current=step]:no-underline"
    >
      {label}
    </button>
  );
}
