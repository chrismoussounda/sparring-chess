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
  /** Text-like, for a move among others in a line, where chips would crowd the text. */
  plain?: boolean;
}

/**
 * A quoted move: hover or focus shows the position after it on the board, a click or Enter plays
 * the line. A first tap only shows the position, since a touch screen cannot hover.
 */
export function MoveButton({
  move,
  label,
  active = false,
  onPlay,
  describedBy,
  plain = false,
}: MoveButtonProps) {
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
      className={`whitespace-nowrap rounded-md px-1 text-accent hover:bg-accent/20 focus-visible:bg-accent/20 aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink ${plain ? 'font-medium' : 'bg-soft font-semibold'}`}
    >
      {label}
    </button>
  );
}
