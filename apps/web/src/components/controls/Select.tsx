import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { listKey, typeahead } from './logic';

export interface SelectOption<T> {
  value: T;
  label: string;
  /** Options sharing a group are listed under its heading, in the order given. */
  group?: string;
}

interface SelectProps<T> {
  label: string;
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  size?: 'md' | 'sm';
  className?: string;
}

interface Place {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

/**
 * A listbox in a popover. The popover sits in the top layer, so no scroll box or sheet clips it,
 * while staying inside its sheet in the DOM, so the sheet's focus trap still counts it as inside.
 */
export function Select<T extends string | number>({
  label,
  value,
  options,
  onChange,
  size = 'md',
  className = '',
}: SelectProps<T>) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState<Place | null>(null);
  const typed = useRef({ text: '', at: 0 });

  const selected = options.findIndex((o) => o.value === value);
  const current = options[selected];

  const show = (highlight = selected) => {
    setActive(highlight >= 0 ? highlight : 0);
    setOpen(true);
  };

  const hide = (refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  const pick = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    hide();
  };

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    if (!open) {
      if (el.matches(':popover-open')) el.hidePopover();
      return;
    }
    const measure = () => {
      const box = trigger.current?.getBoundingClientRect();
      if (!box) return;
      const below = window.innerHeight - box.bottom - 8;
      const above = box.top - 8;
      const width = Math.max(box.width, 180);
      const left = Math.min(box.left, window.innerWidth - width - 8);
      setPlace(
        below >= 200 || below >= above
          ? { top: box.bottom + 4, left, width, maxHeight: Math.min(320, below) }
          : {
              bottom: window.innerHeight - box.top + 4,
              left,
              width,
              maxHeight: Math.min(320, above),
            },
      );
    };
    measure();
    if (!el.matches(':popover-open')) el.showPopover();
    el.focus({ preventScroll: true });
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Sheets close on Escape from a document listener; a window listener runs first and keeps it.
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      hide();
    };
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) hide(false);
    };
    window.addEventListener('keydown', onEscape, true);
    window.addEventListener('pointerdown', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onEscape, true);
      window.removeEventListener('pointerdown', onOutside, true);
    };
  }, [open]);

  useEffect(() => {
    if (open && active >= 0)
      document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, id]);

  const onListKey = (event: KeyboardEvent) => {
    const next = listKey(event.key, active, options.length);
    if (next !== null) {
      event.preventDefault();
      setActive(next);
      return;
    }
    const searching = event.timeStamp - typed.current.at < 700 && typed.current.text !== '';
    if (event.key === 'Enter' || (event.key === ' ' && !searching)) {
      event.preventDefault();
      pick(active);
      return;
    }
    if (event.key === 'Tab') {
      pick(active);
      return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (event.key === ' ') event.preventDefault();
      const now = event.timeStamp;
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + event.key;
      typed.current = { text, at: now };
      const found = typeahead(
        options.map((o) => o.label),
        text,
        active,
      );
      if (found !== null) setActive(found);
    }
  };

  const onTriggerKey = (event: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      show();
    }
  };

  let lastGroup: string | undefined;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={`${label}: ${current?.label ?? ''}`}
        onClick={() => (open ? hide() : show())}
        onKeyDown={onTriggerKey}
        className={`flex min-w-0 items-center justify-between gap-2 rounded-xl border border-line bg-surface text-left text-ink hover:border-muted focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
          size === 'sm' ? 'h-8 px-2.5 text-xs' : 'min-h-11 px-3 py-2 text-sm'
        } ${className}`}
      >
        <span className="truncate">{current?.label}</span>
        <svg
          aria-hidden
          viewBox="0 0 16 16"
          className={`size-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
        >
          <path d="M4 6l4 4 4-4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div
        ref={list}
        id={`${id}-list`}
        popover="manual"
        data-vaul-no-drag
        role="listbox"
        tabIndex={-1}
        aria-label={label}
        aria-activedescendant={open && active >= 0 ? `${id}-${active}` : undefined}
        onKeyDown={onListKey}
        className="m-0 overflow-y-auto rounded-xl border border-line bg-surface p-1 text-sm text-ink shadow-lg outline-none"
        style={
          place
            ? {
                position: 'fixed',
                inset: 'auto',
                top: place.top,
                bottom: place.bottom,
                left: place.left,
                width: place.width,
                maxHeight: place.maxHeight,
              }
            : undefined
        }
      >
        {open &&
          options.map((option, index) => {
            const heading = option.group !== lastGroup ? option.group : undefined;
            lastGroup = option.group;
            return (
              <div key={String(option.value)}>
                {heading && (
                  <div
                    role="presentation"
                    className="px-2.5 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase"
                  >
                    {heading}
                  </div>
                )}
                <div
                  id={`${id}-${index}`}
                  role="option"
                  aria-selected={index === selected}
                  onPointerMove={() => setActive(index)}
                  onClick={() => pick(index)}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 ${
                    index === active ? 'bg-soft text-soft-ink' : ''
                  }`}
                >
                  <span className="min-w-0">{option.label}</span>
                  {index === selected && (
                    <svg
                      aria-hidden
                      viewBox="0 0 16 16"
                      className="size-4 shrink-0"
                      fill="none"
                      stroke="currentColor"
                    >
                      <path
                        d="M3.5 8.5l3 3 6-7"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </>
  );
}
