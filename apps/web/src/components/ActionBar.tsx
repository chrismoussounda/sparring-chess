import type { ReactNode } from 'react';
import { setMicSlot } from '../voice/micSlot.js';
import { BAR_ICONS } from './barIcons.js';

interface BarButtonProps {
  label: string;
  /** An SVG path on a 24×24 grid, or a glyph such as ½. */
  icon: string;
  glyph?: boolean;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'plain' | 'danger' | 'primary';
  pressed?: boolean;
  /** Icon only, the label read out instead: for arrows whose meaning is plain. */
  iconOnly?: boolean;
}

export function BarButton({
  label,
  icon,
  glyph,
  onClick,
  disabled,
  tone = 'plain',
  pressed,
  iconOnly,
}: BarButtonProps) {
  const colors =
    tone === 'primary'
      ? 'bg-accent text-accent-ink'
      : tone === 'danger'
        ? 'text-danger hover:bg-soft'
        : 'text-ink hover:bg-soft';
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={iconOnly ? label : undefined}
      className={`flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[10.5px] leading-tight font-semibold tracking-tight disabled:opacity-35 ${colors}`}
    >
      {glyph ? (
        <span aria-hidden className="text-lg leading-5 font-bold">
          {icon}
        </span>
      ) : (
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={icon === BAR_ICONS.more ? 3 : 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d={icon} />
        </svg>
      )}
      {!iconOnly && <span className="max-w-full truncate">{label}</span>}
    </button>
  );
}

/** The phone row of game actions, above the navigation; the microphone docks at its start. */
export function ActionBar({
  label,
  mic,
  children,
}: {
  label: string;
  /** Docks the microphone at the start of the bar instead of letting it float. */
  mic?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className="flex h-14 shrink-0 items-center gap-0.5 border-t border-line md:hidden"
    >
      {mic && <div ref={setMicSlot} className="flex shrink-0 items-center pr-1 empty:hidden" />}
      {children}
    </div>
  );
}
