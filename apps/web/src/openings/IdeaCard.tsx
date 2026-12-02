import { pickLanguage, type OpeningIdea, type RepertoireColor } from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AskCoach } from '../components/AskCoach.js';
import { button } from '../components/ui.js';
import { useStudyAsk } from './useStudyAsk.js';

interface Props {
  idea: OpeningIdea;
  fen: string;
  history: readonly string[];
  color: RepertoireColor;
}

export function IdeaCard({ idea, fen, history, color }: Props) {
  const { t, i18n } = useTranslation();
  const text = idea.text[pickLanguage([i18n.language])];
  const [asking, setAsking] = useState(false);
  const { answers, ask } = useStudyAsk({ kind: 'idea', id: idea.id, color });
  return (
    <section
      aria-label={t('openingIdea.title')}
      className="flex flex-col gap-1 rounded-md border border-sky-300 bg-sky-50 p-3 text-sm dark:border-sky-800 dark:bg-sky-950"
    >
      <h2 className="font-semibold">{text.title}</h2>
      {(['plan', 'structure', 'watch'] as const).map((part) => (
        <p key={part}>
          <span className="font-medium">{t(`openingIdea.${part}`)}</span> {text[part]}
        </p>
      ))}
      {asking ? (
        <div className="mt-2">
          <AskCoach answers={answers} onAsk={(question) => ask(question, fen, history)} />
        </div>
      ) : (
        <button
          type="button"
          className={`${button} mt-2 self-start`}
          onClick={() => setAsking(true)}
        >
          {t('openingIdea.ask')}
        </button>
      )}
    </section>
  );
}
