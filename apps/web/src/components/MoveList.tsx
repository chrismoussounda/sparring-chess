import type { MoveClass, MoveNote, PlayedMove } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { formatClock } from '../games/clock.js';
import { MARKS } from '../games/marks.js';
import { useSan } from '../i18n/useSan.js';

interface Props {
  moves: PlayedMove[];
  ply: number;
  onSelect: (ply: number) => void;
  grades?: Record<number, MoveClass>;
  notes?: Record<number, MoveNote>;
  clocks?: Record<number, number>;
  troubleBelowMs?: number | null;
  className?: string;
}

export function MoveList({
  moves,
  ply,
  onSelect,
  grades,
  notes,
  clocks,
  troubleBelowMs,
  className = 'max-h-64 md:max-h-96',
}: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const list = useRef<HTMLOListElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  // Scrolls the list only: scrollIntoView would also scroll the page on phones.
  useEffect(() => {
    const box = list.current;
    const item = current.current;
    if (!box || !item) return;
    const top = item.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (top + item.offsetHeight > box.scrollTop + box.clientHeight)
      box.scrollTop = top + item.offsetHeight - box.clientHeight;
  }, [ply]);

  const rows = [];
  for (let i = 0; i < moves.length; i += 2) rows.push(moves.slice(i, i + 2));

  return (
    <ol
      ref={list}
      className={`grid auto-rows-min grid-cols-[2.5rem_1fr_1fr] overflow-y-auto text-sm tabular-nums ${className}`}
    >
      {rows.map((pair, row) => (
        <li key={row} className="contents">
          <span className="px-2 py-1 text-muted">{row + 1}.</span>
          {pair.map((move, col) => {
            const movePly = row * 2 + col + 1;
            const active = movePly === ply;
            return (
              <button
                key={movePly}
                ref={active ? current : undefined}
                type="button"
                onClick={() => onSelect(movePly)}
                aria-current={active ? 'step' : undefined}
                className="flex items-baseline gap-1 rounded-md px-2 py-1 text-left font-medium text-ink hover:bg-soft aria-[current=step]:bg-accent aria-[current=step]:text-accent-ink"
              >
                <span>
                  {san(move.san)}
                  {grades?.[movePly] && MARKS[grades[movePly]] && (
                    <abbr
                      title={t(`coach.grades.${grades[movePly]}`)}
                      className={`ml-0.5 font-bold no-underline ${active ? '' : MARKS[grades[movePly]]!.color}`}
                    >
                      {MARKS[grades[movePly]]!.mark}
                    </abbr>
                  )}
                  {notes?.[movePly] && (
                    <abbr
                      title={t(`review.note.${notes[movePly].position}`)}
                      className={`ml-0.5 align-super text-[0.6rem] no-underline ${active ? '' : 'text-accent'}`}
                    >
                      ●
                    </abbr>
                  )}
                </span>
                {clocks?.[movePly] !== undefined && (
                  <span
                    className={`ml-auto text-xs tabular-nums ${
                      !active && troubleBelowMs && clocks[movePly] < troubleBelowMs
                        ? 'text-danger'
                        : 'opacity-60'
                    }`}
                  >
                    {formatClock(clocks[movePly])}
                  </span>
                )}
              </button>
            );
          })}
        </li>
      ))}
    </ol>
  );
}
