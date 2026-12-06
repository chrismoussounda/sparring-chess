import { useId, type ReactNode } from 'react';

interface ToggleProps {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}

const row =
  'group flex w-full items-center gap-3 rounded-lg py-1.5 text-left text-sm text-ink outline-none disabled:opacity-40';
const ring =
  'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent';

function Hint({ id, hint }: { id: string; hint: ReactNode }) {
  return (
    <span id={id} className="block text-xs text-muted">
      {hint}
    </span>
  );
}

/** An on/off setting: label first, track at the end of the row. */
export function Switch({ label, checked, onChange, hint, disabled, className = '' }: ToggleProps) {
  const hintId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={hint ? hintId : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`${row} justify-between ${className}`}
    >
      <span className="flex min-w-0 flex-col gap-0.5">
        <span>{label}</span>
        {hint && <Hint id={hintId} hint={hint} />}
      </span>
      <span
        aria-hidden
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${ring} ${
          checked ? 'bg-accent' : 'bg-line'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-5 rounded-full shadow-sm transition-transform ${
            checked ? 'translate-x-4 bg-accent-ink' : 'bg-surface'
          }`}
        />
      </span>
    </button>
  );
}

/** A choice that reads as a sentence: box first, then the label. */
export function Checkbox({
  label,
  checked,
  onChange,
  hint,
  disabled,
  className = '',
}: ToggleProps) {
  const hintId = useId();
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-describedby={hint ? hintId : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`${row} items-start ${className}`}
    >
      <span
        aria-hidden
        className={`mt-px grid size-5 shrink-0 place-items-center rounded-md border transition-colors ${ring} ${
          checked ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface'
        }`}
      >
        {checked && (
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor">
            <path
              d="M3.5 8.5l3 3 6-7"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span>{label}</span>
        {hint && <Hint id={hintId} hint={hint} />}
      </span>
    </button>
  );
}
