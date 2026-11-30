import type { Score, Side } from '@sparring/shared';
import { formatScore, whiteBarPercent } from '../engine/evaluation.js';

interface Props {
  /** From White's side; null while the first result is pending. */
  score: Score | null;
  orientation: Side;
}

export function EvalBar({ score, orientation }: Props) {
  const white = score ? whiteBarPercent(score) : 50;
  const label = score ? formatScore(score) : '…';
  const whiteBottom = orientation === 'white';
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={label}
      className={`relative flex w-4 shrink-0 overflow-hidden rounded-sm bg-stone-800 ${
        whiteBottom ? 'flex-col-reverse' : 'flex-col'
      }`}
    >
      <div
        className="bg-stone-100 transition-[height] duration-500"
        style={{ height: `${white}%` }}
      />
      <span
        className={`absolute inset-x-0 text-center text-[9px] leading-4 font-semibold [writing-mode:vertical-rl] ${
          white >= 50 === whiteBottom ? 'bottom-1 text-stone-800' : 'top-1 text-stone-100'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
