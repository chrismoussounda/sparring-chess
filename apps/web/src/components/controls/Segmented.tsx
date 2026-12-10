import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { radioKey } from './logic';

export interface SegmentOption<T> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
}

interface SegmentedProps<T> {
  label: string;
  value: T | null;
  options: SegmentOption<T>[];
  onChange: (value: T) => void;
  columns?: number;
  size?: 'md' | 'sm';
  className?: string;
}

/** One choice out of a few, as a radio group: arrows move and pick, Tab leaves the group. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  columns = options.length,
  size = 'md',
  className = '',
}: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = options.findIndex((o) => o.value === value);
  const focusable = selected >= 0 ? selected : options.findIndex((o) => !o.disabled);

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    let next = radioKey(event.key, index, options.length);
    if (next === null) return;
    event.preventDefault();
    const onward =
      event.key === 'Home' ? 'ArrowRight' : event.key === 'End' ? 'ArrowLeft' : event.key;
    for (let tries = 0; options[next]?.disabled && tries < options.length; tries++) {
      next = radioKey(onward, next, options.length)!;
    }
    const option = options[next];
    if (!option || option.disabled) return;
    onChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`grid gap-1 rounded-xl border border-line bg-surface p-1 ${className}`}
      style={{
        // One row: each choice gets its label's width and an equal share of the rest, so a long label does not break.
        gridTemplateColumns:
          columns === options.length
            ? `repeat(${columns}, minmax(min(3rem, calc((100% - ${columns - 1} * 0.25rem) / ${columns})), auto))`
            : `repeat(${columns}, minmax(0, 1fr))`,
      }}
    >
      {options.map((option, index) => {
        const on = index === selected;
        return (
          <button
            key={String(option.value)}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={option.disabled}
            tabIndex={index === focusable ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => onKeyDown(e, index)}
            className={`min-w-0 rounded-lg px-1.5 font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent disabled:opacity-40 ${
              size === 'sm' ? 'h-8 text-xs' : 'min-h-10 py-1.5 text-sm'
            } ${on ? 'bg-accent text-accent-ink' : 'text-ink hover:bg-soft'}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
