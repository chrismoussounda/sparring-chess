import type { Score, Side } from '@sparring/shared';
import { useState } from 'react';
import { formatScore, whiteBarPercent } from '../engine/evaluation.js';

interface Props {
  /** From White's side; null while the shown position is still being analysed. */
  score: Score | null;
  /** Set when the shown position is already decided (mate or a drawn end). */
  result?: '1-0' | '0-1' | '1/2-1/2';
  orientation: Side;
}

const RESULT_PERCENT = { '1-0': 100, '0-1': 0, '1/2-1/2': 50 } as const;

export function EvalBar({ score, result, orientation }: Props) {
  const current = result
    ? { white: RESULT_PERCENT[result], label: result }
    : score
      ? { white: whiteBarPercent(score), label: formatScore(score) }
      : null;
  // Keeping the last value while a new position is analysed stops the bar dropping to even on every move.
  const [held, setHeld] = useState(current);
  if (current && (current.white !== held?.white || current.label !== held.label)) setHeld(current);
  const { white, label } = current ?? held ?? { white: 50, label: '…' };
  const whiteBottom = orientation === 'white';
  const whiteLeads = white >= 50;
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={label}
      className={`relative flex w-4 shrink-0 overflow-hidden rounded-sm bg-black-side ${
        whiteBottom ? 'flex-col-reverse' : 'flex-col'
      }`}
    >
      <div
        className="bg-white-side transition-[height] duration-500"
        style={{ height: `${white}%` }}
      />
      <span
        className={`absolute inset-x-0 text-[9px] leading-4 font-semibold [writing-mode:vertical-rl] ${
          whiteLeads === whiteBottom ? 'bottom-1 text-end' : 'top-1 text-start'
        } ${whiteLeads ? 'text-black-side' : 'text-white-side'}`}
      >
        {label}
      </span>
    </div>
  );
}
