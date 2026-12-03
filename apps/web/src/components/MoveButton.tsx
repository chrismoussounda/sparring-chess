import type { PlayedMove } from '@sparring/shared';
import { useRef } from 'react';
import type { MovePreview } from './useMovePreview.js';

interface MoveButtonProps {
  id: string;
  move: PlayedMove;
  label: string;
  active: boolean;
  preview: MovePreview;
  onPlay: () => void;
  describedBy?: string;
  mono?: boolean;
}

/**
 * A quoted move: hover or focus shows the position after it, a click or Enter plays the line
 * on the main board. A first tap only shows the position, since a touch screen cannot hover.
 */
export function MoveButton({
  id,
  move,
  label,
  active,
  preview,
  onPlay,
  describedBy,
  mono,
}: MoveButtonProps) {
  const pointer = useRef<string | null>(null);
  const showFrom = (element: HTMLElement, touch: boolean) =>
    preview.show({ id, move, rect: element.getBoundingClientRect(), touch });

  return (
    <button
      type="button"
      aria-current={active ? 'step' : undefined}
      aria-describedby={describedBy}
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') showFrom(e.currentTarget, false);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse') preview.hide(id);
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) showFrom(e.currentTarget, false);
      }}
      onBlur={() => preview.hide(id)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') preview.hide(id);
      }}
      onClick={(e) => {
        const touch = pointer.current === 'touch' || pointer.current === 'pen';
        pointer.current = null;
        if (touch && preview.shown?.id !== id) {
          showFrom(e.currentTarget, true);
          return;
        }
        preview.hide();
        onPlay();
      }}
      className={`${mono ? 'font-mono ' : ''}whitespace-nowrap rounded px-0.5 underline decoration-dotted underline-offset-2 hover:bg-stone-200 aria-[current=step]:bg-stone-800 aria-[current=step]:text-stone-50 aria-[current=step]:no-underline dark:hover:bg-stone-800 dark:aria-[current=step]:bg-stone-200 dark:aria-[current=step]:text-stone-900`}
    >
      {label}
    </button>
  );
}
