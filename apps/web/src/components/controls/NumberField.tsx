import { useState } from 'react';
import { clamp, parseNumber } from './logic';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  id?: string;
  className?: string;
}

const stepper =
  'grid size-9 shrink-0 place-items-center rounded-lg text-lg leading-none text-ink hover:bg-soft disabled:opacity-30';

/** Whole numbers with − and + buttons instead of the browser's spinner. */
export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  id,
  className = '',
}: NumberFieldProps) {
  const [text, setText] = useState(String(value));
  const [shownFor, setShownFor] = useState(value);
  if (shownFor !== value) {
    setShownFor(value);
    if (parseNumber(text) !== value) setText(String(value));
  }

  const commit = (next: number) => {
    const bounded = clamp(next, min, max);
    setText(String(bounded));
    if (bounded !== value) onChange(bounded);
  };

  return (
    <div
      className={`flex h-11 items-center gap-1 rounded-xl border border-line bg-surface px-1 focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent ${className}`}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={`${label} −${step}`}
        className={stepper}
        disabled={value <= min}
        onClick={() => commit(value - step)}
      >
        −
      </button>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        role="spinbutton"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          const parsed = parseNumber(event.target.value);
          if (parsed !== null && parsed >= min && parsed <= max) onChange(parsed);
        }}
        onBlur={() => commit(parseNumber(text) ?? value)}
        onKeyDown={(event) => {
          const typed = parseNumber(text) ?? value;
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            commit(typed + (event.key === 'ArrowUp' ? step : -step));
          } else if (event.key === 'Enter') commit(typed);
        }}
        className="w-full min-w-0 bg-transparent text-center text-sm text-ink tabular-nums outline-none"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={`${label} +${step}`}
        className={stepper}
        disabled={value >= max}
        onClick={() => commit(value + step)}
      >
        +
      </button>
    </div>
  );
}
