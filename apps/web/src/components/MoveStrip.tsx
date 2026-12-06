import type { MoveClass, PlayedMove } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { MARKS } from '../games/marks.js';
import { useSan } from '../i18n/useSan.js';

interface Props {
  moves: Pick<PlayedMove, 'san'>[];
  ply: number;
  onSelect: (ply: number) => void;
  grades?: Record<number, MoveClass>;
  className?: string;
}

const arrow =
  'flex size-9 shrink-0 items-center justify-center rounded-lg text-ink hover:bg-soft disabled:opacity-30';

function Chevron({ path }: { path: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

/** The moves on one line that scrolls sideways, for phones where the board keeps the height. */
export function MoveStrip({ moves, ply, onSelect, grades, className = '' }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const strip = useRef<HTMLOListElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  // Scrolls the strip only: scrollIntoView would also move the page.
  useEffect(() => {
    const box = strip.current;
    if (!box) return;
    const item = current.current;
    if (!item) {
      box.scrollLeft = 0;
      return;
    }
    const left =
      item.getBoundingClientRect().left - box.getBoundingClientRect().left + box.scrollLeft;
    if (left < box.scrollLeft) box.scrollLeft = left - 8;
    else if (left + item.offsetWidth > box.scrollLeft + box.clientWidth)
      box.scrollLeft = left + item.offsetWidth - box.clientWidth + 8;
  }, [ply, moves.length]);

  return (
    <div
      role="group"
      aria-label={t('play.moves')}
      className={`flex h-10 items-center gap-1 rounded-xl border border-line bg-surface px-1 ${className}`}
    >
      <button
        type="button"
        className={arrow}
        onClick={() => onSelect(ply - 1)}
        disabled={ply === 0}
        aria-label={t('play.previous')}
      >
        <Chevron path="M15 18l-6-6 6-6" />
      </button>
      <ol
        ref={strip}
        className="flex min-w-0 flex-1 items-center overflow-x-auto overscroll-x-contain text-sm tabular-nums [scrollbar-width:none]"
      >
        {moves.length === 0 && <li className="px-2 text-muted">{t('play.noMoves')}</li>}
        {moves.map((move, i) => {
          const movePly = i + 1;
          const active = movePly === ply;
          const grade = grades?.[movePly] && MARKS[grades[movePly]];
          return (
            <li key={movePly} className="flex shrink-0 items-center">
              {i % 2 === 0 && <span className="pl-1.5 text-muted">{movePly / 2 + 0.5}.</span>}
              <button
                ref={active ? current : undefined}
                type="button"
                onClick={() => onSelect(movePly)}
                aria-current={active ? 'step' : undefined}
                className="rounded-md px-1.5 py-1 font-medium whitespace-nowrap text-ink aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink"
              >
                {san(move.san)}
                {grade && (
                  <abbr
                    title={t(`coach.grades.${grades[movePly]}`)}
                    className={`ml-0.5 font-bold no-underline ${grade.color}`}
                  >
                    {grade.mark}
                  </abbr>
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className={arrow}
        onClick={() => onSelect(ply + 1)}
        disabled={ply === moves.length}
        aria-label={t('play.next')}
      >
        <Chevron path="M9 18l6-6-6-6" />
      </button>
    </div>
  );
}
