import type { MoveClass } from '@sparring/shared';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MARKS } from '../games/marks.js';

const HEIGHT = 64;
const DOT = 3;
const DOTS = new Set<MoveClass>(['mistake', 'blunder', 'missed-win']);

interface Props {
  curve: number[];
  ply: number;
  grades: Record<number, MoveClass>;
  onSelect: (ply: number) => void;
}

export function EvalGraph({ curve, ply, grades, onSelect }: Props) {
  const { t } = useTranslation();
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  const last = curve.length - 1;
  const x = (p: number) => (last > 0 ? (p / last) * width : 0);
  const y = (win: number) => DOT + (1 - win / 100) * (HEIGHT - 2 * DOT);
  const area = `M0,${HEIGHT} ${curve.map((w, p) => `L${x(p)},${y(w)}`).join(' ')} L${width},${HEIGHT}Z`;

  const select = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onSelect(Math.round(((event.clientX - box.left) / box.width) * last));
  };

  const keys: Record<string, number> = {
    ArrowLeft: ply - 1,
    ArrowRight: ply + 1,
    Home: 0,
    End: last,
  };
  // Stopped here so the page's own arrow keys do not move a second ply.
  const step = (event: KeyboardEvent<SVGSVGElement>) => {
    const target = keys[event.key];
    if (target === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    onSelect(Math.min(last, Math.max(0, target)));
  };

  return (
    <svg
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-keyshortcuts="ArrowLeft ArrowRight Home End"
      aria-label={t('review.graph')}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={ply}
      onPointerDown={select}
      onKeyDown={step}
      className="h-16 w-full cursor-pointer touch-none rounded-lg bg-stone-700 dark:bg-stone-800"
    >
      {width > 0 && (
        <>
          <path d={area} className="fill-stone-100 dark:fill-stone-300" />
          <line
            x1={0}
            x2={width}
            y1={HEIGHT / 2}
            y2={HEIGHT / 2}
            className="stroke-stone-400"
            strokeDasharray="3 3"
          />
          {Object.entries(grades).map(([p, grade]) =>
            DOTS.has(grade) ? (
              <circle
                key={p}
                cx={x(Number(p))}
                cy={y(curve[Number(p)] ?? 50)}
                r={DOT}
                className={`fill-current ${MARKS[grade]!.color}`}
              />
            ) : null,
          )}
          <line
            x1={x(ply)}
            x2={x(ply)}
            y1={0}
            y2={HEIGHT}
            className="stroke-accent"
            strokeWidth={2}
          />
        </>
      )}
    </svg>
  );
}
