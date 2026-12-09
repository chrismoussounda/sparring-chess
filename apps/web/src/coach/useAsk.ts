import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Answer } from '../components/AskCoach.js';
import { useIsNewPlayer } from '../players/usePlayer.js';
import { usePrefs } from '../prefs.js';
import { askCoach, type StudyRef } from './api.js';
import { coachSettings } from './settings.js';

/** Questions to the coach about a position, each answer streamed into the list. */
export function useAsk(about?: StudyRef) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const isNew = useIsNewPlayer();
  const [answers, setAnswers] = useState<Answer[]>([]);
  const { kind, id: aboutId, color } = about ?? {};

  const ask = useCallback(
    (question: string, fen: string, history: readonly string[]) => {
      const id = `q-${Date.now().toString(36)}`;
      const update = (patch: Partial<Answer>) =>
        setAnswers((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      setAnswers((list) => [...list, { id, question, text: '', pending: true, fens: [fen] }]);
      const { lang, tone, simple } = coachSettings(prefs, i18n.language, isNew);
      let streamed = '';
      askCoach(
        {
          fen,
          question,
          history: [...history],
          lang,
          tone,
          ...(simple && { simple }),
          ...(kind && aboutId && { about: { kind, id: aboutId, ...(color && { color }) } }),
        },
        (delta) => {
          streamed += delta;
          update({ text: streamed });
        },
      )
        .then((text) => update({ text, pending: false }))
        .catch(() => update({ text: t('coach.unavailable'), pending: false }));
    },
    [prefs, i18n.language, isNew, t, kind, aboutId, color],
  );

  return { answers, ask, clear: () => setAnswers([]) };
}
