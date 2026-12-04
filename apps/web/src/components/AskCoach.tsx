import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listenForQuestion, useAsker, useQuestionVoice } from '../voice/asker.js';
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
  const closed = disabled || busy;
  const ask = useAsker(closed ? null : onAsk);
  const voice = useQuestionVoice();
  const listening = voice.listening === ask;

  return (
    <div className="@container flex flex-col gap-2">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = question.trim();
          if (!trimmed) return;
          onAsk(trimmed);
          setQuestion('');
        }}
      >
        <div className="relative flex min-w-0 flex-1 basis-full @xs:basis-0">
          <input
            type="text"
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={placeholder ?? t('coach.askPlaceholder')}
            aria-label={placeholder ?? t('coach.askPlaceholder')}
            className={`min-w-0 flex-1 rounded-md border border-stone-300 bg-transparent py-2 pl-3 text-sm dark:border-stone-700 ${voice.canListen ? 'pr-9' : 'pr-3'}`}
          />
          {voice.canListen && (
            <button
              type="button"
              aria-label={listening ? t('voice.mic.stopListening') : t('voice.mic.askByVoice')}
              aria-pressed={listening}
              disabled={closed && !listening}
              onClick={() => listenForQuestion(ask)}
              className="absolute inset-y-1 right-0.5 flex w-8 items-center justify-center rounded text-stone-600 hover:bg-stone-200 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:opacity-40 aria-pressed:bg-red-600 aria-pressed:text-stone-50 dark:text-stone-300 dark:hover:bg-stone-800 dark:aria-pressed:bg-red-500 dark:aria-pressed:text-stone-50"
            >
              {listening && (
                <span
                  aria-hidden
                  className="absolute inset-0 animate-ping rounded bg-red-500/30 motion-reduce:hidden"
                />
              )}
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </button>
          )}
        </div>
        <button type="submit" className={`${button} ml-auto`} disabled={closed || !question.trim()}>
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
