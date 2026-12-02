import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { askCoach, type StudyRef } from '../coach/api.js';
import { coachSettings } from '../coach/settings.js';
import type { Answer } from '../components/AskCoach.js';
import { usePrefs } from '../prefs.js';

export function useStudyAsk(about: StudyRef) {
  const { t, i18n } = useTranslation();
  const prefs = usePrefs();
  const [answers, setAnswers] = useState<Answer[]>([]);
  const { kind, id: aboutId, color } = about;

  const ask = useCallback(
    (question: string, fen: string, history: readonly string[]) => {
      const id = `q-${Date.now().toString(36)}`;
      const update = (patch: Partial<Answer>) =>
        setAnswers((list) => list.map((a) => (a.id === id ? { ...a, ...patch } : a)));
      setAnswers((list) => [...list, { id, question, text: '', pending: true }]);
      const { lang, tone } = coachSettings(prefs, i18n.language);
      let streamed = '';
      askCoach(
        {
          fen,
          question,
          history: [...history],
          lang,
          tone,
          about: { kind, id: aboutId, ...(color && { color }) },
        },
        (delta) => {
          streamed += delta;
          update({ text: streamed });
        },
      )
        .then((text) => update({ text, pending: false }))
        .catch(() => update({ text: t('coach.unavailable'), pending: false }));
    },
    [prefs, i18n.language, t, kind, aboutId, color],
  );

  return { answers, ask, clear: () => setAnswers([]) };
}
