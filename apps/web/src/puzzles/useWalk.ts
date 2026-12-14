import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { walkLine, withExchange } from './session.js';
import { walkEnd, walkEndText, walkStepText, type Refutation, type Walk } from './walk.js';

/** A line played out step by step after a puzzle, with what each move does and how it ends. */
export function useWalk(side: 'w' | 'b') {
  const { t } = useTranslation();
  const san = useSan();
  const [walk, setWalk] = useState<Walk | null>(null);
  const start = useCallback(
    (base: string, line: readonly string[], explained: boolean, refutation: Refutation | null) =>
      setWalk({
        base,
        line,
        steps: walkLine(base, withExchange(base, line)),
        at: 1,
        explained,
        refutation,
      }),
    [],
  );
  // An engine line can come in after the walk is open: a walk of its start takes it, and a step
  // shown past the moves both share (an exchange the line replaces) falls back to the last shared.
  const grow = useCallback(
    (base: string, line: readonly string[]) =>
      setWalk((w) => {
        if (
          !w ||
          w.base !== base ||
          line.length <= w.line.length ||
          w.line.some((move, i) => line[i] !== move)
        ) {
          return w;
        }
        const steps = walkLine(base, withExchange(base, line));
        const shared = steps.findIndex((step, i) => step.fen !== w.steps[i]?.fen);
        const at = Math.min(w.at, shared < 0 ? steps.length : shared);
        return { ...w, line, steps, at };
      }),
    [],
  );
  const show = useCallback((at: number) => setWalk((w) => w && { ...w, at }), []);
  const close = useCallback(() => setWalk(null), []);
  return {
    walk,
    step: walk && walk.at > 0 ? walk.steps[walk.at - 1] : undefined,
    stepText: walk && walkStepText(t, san, walk, side),
    endText: walk && walkEndText(t, walkEnd(walk.base, walk.steps, side), walk.refutation),
    start,
    grow,
    show,
    close,
  };
}
