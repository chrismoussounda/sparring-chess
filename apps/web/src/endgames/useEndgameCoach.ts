import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAsk } from '../coach/useAsk.js';
import { useSan } from '../i18n/useSan.js';
import { usePrefs } from '../prefs.js';
import type { EndgameTask } from './trainer.js';
import type { Wrong } from './useEndgameTrainer.js';

export type ExplainKind = 'mine' | 'theirs';

/** Coach answers about an endgame: a move on request, a wrong move at once. */
export function useEndgameCoach(scope: string, wrong: Wrong | null) {
  const { t } = useTranslation();
  const san = useSan();
  const { answers, ask } = useAsk(scope);
  const busy = answers.some((a) => a.pending);
  const off = usePrefs().coachLevel === 'off';

  const explained = useRef<Wrong | null>(null);
  useEffect(() => {
    if (!wrong || explained.current === wrong) return;
    explained.current = wrong;
    if (off) return;
    ask(t(`endgames.coach.wrong.${wrong.result}`, { move: san(wrong.move) }), wrong.before, []);
  }, [wrong, off, ask, t, san]);

  return {
    answers,
    busy,
    hidden: off && answers.length === 0,
    explain: (kind: ExplainKind, fen: string, move: string) =>
      ask(t(`endgames.coach.${kind}`, { move: san(move) }), fen, []),
    askAbout: (question: string, fen: string) => ask(question, fen, []),
    plan: (goal: EndgameTask['goal'], fen: string) =>
      ask(t(`endgames.coach.plan.${goal}`), fen, []),
  };
}
