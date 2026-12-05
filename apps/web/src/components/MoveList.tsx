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
}

export function MoveList({ moves, ply, onSelect, grades, notes, clocks, troubleBelowMs }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [ply]);

  const rows = [];
  for (let i = 0; i < moves.length; i += 2) rows.push(moves.slice(i, i + 2));

  return (
    <ol className="grid max-h-64 grid-cols-[2.5rem_1fr_1fr] overflow-y-auto tabular-nums text-sm md:max-h-96">
      {rows.map((pair, row) => (
        <li key={row} className="contents">
          <span className="px-2 py-1 text-stone-500">{row + 1}.</span>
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
                className="flex items-baseline gap-1 rounded px-2 py-1 text-left hover:bg-stone-200 aria-[current=step]:bg-stone-800 aria-[current=step]:text-stone-50 dark:hover:bg-stone-800 dark:aria-[current=step]:bg-stone-200 dark:aria-[current=step]:text-stone-900"
              >
                <span>
                  {san(move.san)}
                  {grades?.[movePly] && MARKS[grades[movePly]] && (
                    <abbr
                      title={t(`coach.grades.${grades[movePly]}`)}
                      className={`ml-0.5 font-bold no-underline ${MARKS[grades[movePly]]!.color}`}
                    >
                      {MARKS[grades[movePly]]!.mark}
                    </abbr>
                  )}
                  {notes?.[movePly] && (
                    <abbr
                      title={t(`review.note.${notes[movePly].position}`)}
                      className="ml-0.5 align-super text-[0.6rem] text-sky-600 no-underline dark:text-sky-400"
                    >
                      ●
                    </abbr>
                  )}
                </span>
                {clocks?.[movePly] !== undefined && (
                  <span
                    className={`ml-auto text-xs tabular-nums ${
                      troubleBelowMs && clocks[movePly] < troubleBelowMs
                        ? 'text-red-600 dark:text-red-400'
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
