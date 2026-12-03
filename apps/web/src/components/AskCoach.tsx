import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSpeak } from '../voice/useSpeech.js';
import { button } from './ui.js';

export interface Answer {
  id: string;
  question: string;
  text: string;
  pending: boolean;
}

interface Props {
  answers: Answer[];
  onAsk: (question: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

const MAX_SHOWN = 3;

export function AskCoach({ answers, onAsk, disabled, placeholder }: Props) {
  const { t } = useTranslation();
  const [question, setQuestion] = useState('');
  const busy = answers.some((a) => a.pending);
  const latest = answers.at(-1);
  useSpeak(latest && !latest.pending ? latest.text : null, {
    channel: 'answer',
    skipInitial: true,
  });

  return (
    <div className="flex flex-col gap-2">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = question.trim();
          if (!trimmed) return;
          onAsk(trimmed);
          setQuestion('');
        }}
      >
        <input
          type="text"
          value={question}
          maxLength={500}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={placeholder ?? t('coach.askPlaceholder')}
          aria-label={placeholder ?? t('coach.askPlaceholder')}
          className="min-w-0 flex-1 rounded-md border border-stone-300 bg-transparent px-3 py-2 text-sm dark:border-stone-700"
        />
        <button type="submit" className={button} disabled={disabled || busy || !question.trim()}>
          {t('coach.ask')}
        </button>
      </form>
      {[...answers]
        .reverse()
        .slice(0, MAX_SHOWN)
        .map((answer) => (
          <div key={answer.id} className="flex flex-col gap-1 text-sm" aria-live="polite">
            <p className="font-semibold">{answer.question}</p>
            <p className="whitespace-pre-line">
              {answer.text || (answer.pending ? t('coach.thinking') : '')}
            </p>
          </div>
        ))}
    </div>
  );
}
