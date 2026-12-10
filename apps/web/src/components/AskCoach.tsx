import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listenForQuestion, useAsker, useQuestionVoice } from '../voice/asker.js';
import { useSpeak } from '../voice/useSpeech.js';
import { CoachText } from './CoachText.js';
import { MicButton } from './MicButton.js';
import { button } from './ui.js';

export interface Answer {
  id: string;
  question: string;
  text: string;
  pending: boolean;
  /** Positions the answer may quote moves from, the one asked about first. */
  fens: readonly string[];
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
        <div className="relative flex min-w-0 flex-1 basis-full @2xs:basis-0">
          <input
            type="text"
            value={question}
            maxLength={500}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={placeholder ?? t('coach.askPlaceholder')}
            aria-label={placeholder ?? t('coach.askPlaceholder')}
            className={`min-w-0 flex-1 rounded-xl border border-line bg-page py-2 pl-3 text-sm text-ink placeholder:text-muted ${voice.canListen ? 'pr-9' : 'pr-3'}`}
          />
          {voice.canListen && (
            <MicButton
              listening={listening}
              disabled={closed}
              label={t('voice.mic.askByVoice')}
              onClick={() => listenForQuestion(ask)}
            />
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
              {answer.text ? (
                <CoachText text={answer.text} fens={answer.fens} />
              ) : (
                answer.pending && t('coach.thinking')
              )}
            </p>
          </div>
        ))}
    </div>
  );
}
