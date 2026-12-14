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
        steps: walkLine(base, withExchange(base, line)),
        at: 1,
        explained,
        refutation,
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
    show,
    close,
  };
}
