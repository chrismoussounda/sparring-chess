import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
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
        ? 'text-danger enabled:hover:bg-soft'
        : 'text-ink enabled:hover:bg-soft';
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
      className="hidden h-14 shrink-0 items-center gap-0.5 border-t border-line max-md:has-[>:not(:empty)]:flex"
    >
      {mic && <div ref={setMicSlot} className="flex shrink-0 items-center pr-1 empty:hidden" />}
      {children}
    </div>
  );
}

export function NavigationButtons({
  ply,
  last,
  onNavigate,
  ends = true,
}: {
  ply: number;
  last: number;
  onNavigate: (ply: number) => void;
  /** First and last too, where the bar has room for them. */
  ends?: boolean;
}) {
  const { t } = useTranslation();
  const targets = { first: 0, previous: ply - 1, next: ply + 1, last } as const;
  const steps = ends
    ? (['first', 'previous', 'next', 'last'] as const)
    : (['previous', 'next'] as const);
  return steps.map((to) => (
    <BarButton
      key={to}
      iconOnly
      icon={BAR_ICONS[to]}
      label={t(`play.${to}`)}
      onClick={() => onNavigate(Math.max(0, Math.min(last, targets[to])))}
      disabled={to === 'first' || to === 'previous' ? ply === 0 : ply === last}
    />
  ));
}
