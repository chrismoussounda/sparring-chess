import type { MoveClass, MoveNote, PlayedMove } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';

interface Props {
  moves: PlayedMove[];
  ply: number;
  onSelect: (ply: number) => void;
  /** The coach's grade of some moves, by ply. */
  grades?: Record<number, MoveClass>;
  notes?: Record<number, MoveNote>;
}

const MARKS: Partial<Record<MoveClass, { mark: string; color: string }>> = {
  brilliant: { mark: '!!', color: 'text-teal-600 dark:text-teal-400' },
  inaccuracy: { mark: '?!', color: 'text-amber-600 dark:text-amber-400' },
  mistake: { mark: '?', color: 'text-orange-600 dark:text-orange-400' },
  blunder: { mark: '??', color: 'text-red-600 dark:text-red-400' },
  'missed-win': { mark: '?', color: 'text-purple-600 dark:text-purple-400' },
};

export function MoveList({ moves, ply, onSelect, grades, notes }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const current = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    current.current?.scrollIntoView({ block: 'nearest' });
  }, [ply]);

  const rows = [];
  for (let i = 0; i < moves.length; i += 2) rows.push(moves.slice(i, i + 2));

  return (
    <ol className="grid max-h-64 grid-cols-[2.5rem_1fr_1fr] overflow-y-auto font-mono text-sm md:max-h-96">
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
                className="rounded px-2 py-1 text-left hover:bg-stone-200 aria-[current=step]:bg-stone-800 aria-[current=step]:text-stone-50 dark:hover:bg-stone-800 dark:aria-[current=step]:bg-stone-200 dark:aria-[current=step]:text-stone-900"
              >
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
              </button>
            );
          })}
        </li>
      ))}
    </ol>
  );
}
