import { replay } from '@sparring/shared';
import { Chess } from 'chess.js';
import { useEffect, useState } from 'react';
import type { ExplainView } from './engineGame.js';

export interface ExplainFrame {
  fen: string;
  lastMove: [string, string];
  check: boolean;
}

export interface ExplainLine {
  /** The blunder on the board first, then each move of the opponent's line. */
  frames: ExplainFrame[];
  /** The position the blunder was played in. */
  fen: string;
  move: string;
  reply: string;
}

export function explainLine(startFen: string, explain: ExplainView): ExplainLine | null {
  try {
    const { moves } = replay(startFen, [...explain.before, explain.uci, ...explain.line]);
    const shown = moves.slice(explain.before.length);
    const [move, reply] = shown;
    if (!move || !reply) return null;
    return {
      frames: shown.map((m) => ({
        fen: m.fenAfter,
        lastMove: [m.from, m.to],
        check: new Chess(m.fenAfter).inCheck(),
      })),
      fen: moves[explain.before.length - 1]?.fenAfter ?? startFen,
      move: move.san,
      reply: reply.san,
    };
  } catch {
    return null;
  }
}

/** How long the blunder stays on the board before the line starts, and each move after. */
export const EXPLAIN_FIRST_MS = 1500;
export const EXPLAIN_STEP_MS = 1000;
/** The line's last position stays a little longer, then the board goes back. */
export const EXPLAIN_LAST_MS = 2000;

/** The frame shown now for `explain`; calls `onDone` after the last one. */
export function useExplainReplay(
  explain: ExplainView | null,
  frames: number,
  onDone: () => void,
): number {
  const [shown, setShown] = useState({ explain, step: 0 });
  if (shown.explain !== explain) setShown({ explain, step: 0 });
  const step = shown.explain === explain ? shown.step : 0;
  useEffect(() => {
    if (!explain) return;
    if (frames === 0) return onDone();
    const wait =
      step === 0 ? EXPLAIN_FIRST_MS : step >= frames - 1 ? EXPLAIN_LAST_MS : EXPLAIN_STEP_MS;
    const timer = setTimeout(
      () => (step >= frames - 1 ? onDone() : setShown({ explain, step: step + 1 })),
      wait,
    );
    return () => clearTimeout(timer);
  }, [explain, step, frames, onDone]);
  return Math.min(step, Math.max(0, frames - 1));
}
