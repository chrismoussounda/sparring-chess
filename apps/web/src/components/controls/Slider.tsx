import { useRef, type PointerEvent } from 'react';
import { fractionOf, sliderKey, valueAt, type Range } from './logic';

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** What a screen reader says for the value, e.g. "1200 Elo". */
  valueText?: string;
  disabled?: boolean;
  className?: string;
}

/** A range on the design tokens: drag or tap the track, arrows step, Page keys jump a tenth. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  valueText,
  disabled,
  className = '',
}: SliderProps) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const range: Range = { min, max, step };
  const percent = fractionOf(value, range) * 100;

  const set = (next: number) => {
    if (next !== value) onChange(next);
  };

  const fromPointer = (event: PointerEvent) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    set(valueAt((event.clientX - box.left) / box.width, range));
  };

  return (
    <div
      className={`group relative flex h-8 touch-none items-center select-none ${
        disabled ? 'opacity-40' : 'cursor-pointer'
      } ${className}`}
      data-vaul-no-drag
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return;
        // A bottom sheet's own press handler would take the pointer capture away from the slider.
        event.stopPropagation();
        dragging.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        fromPointer(event);
        event.currentTarget.querySelector<HTMLElement>('[role="slider"]')?.focus();
      }}
      onPointerMove={(event) => {
        if (dragging.current === event.pointerId) fromPointer(event);
      }}
      onPointerUp={() => (dragging.current = null)}
      onPointerCancel={() => (dragging.current = null)}
    >
      <div ref={track} className="relative h-1.5 w-full rounded-full bg-line">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-accent"
          style={{ width: `${percent}%` }}
        />
        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          aria-valuetext={valueText}
          aria-disabled={disabled || undefined}
          onKeyDown={(event) => {
            if (disabled) return;
            const next = sliderKey(event.key, value, range);
            if (next === null) return;
            event.preventDefault();
            set(next);
          }}
          className="absolute top-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-surface shadow-sm outline-none focus-visible:ring-4 focus-visible:ring-accent/30 group-active:scale-110"
          style={{ left: `${percent}%` }}
        />
      </div>
    </div>
  );
}
