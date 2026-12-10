import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import type { GuideAsk } from '../play/engineGame.js';
import { pointsAtSquares, type GuideReply } from '../play/guide.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { button, chip, primaryButton } from './ui.js';

export interface GuidePanelProps {
  guide: GuideAsk;
  picks: readonly string[];
  onAnswer: (reply: GuideReply) => void;
  onSkip: () => void;
}

/** The coach's question before a new player's move, then the right answer. */
export function GuidePanel({ guide, picks, onAnswer, onSkip }: GuidePanelProps) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const { question, answered } = guide;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [question]);
  const list = (items: readonly string[]) =>
    new Intl.ListFormat(i18n.language, { type: 'conjunction' }).format(items);

  const asked = t(`guide.questions.${question.kind}`);
  const answer =
    question.kind === 'king'
      ? t(question.answer.safe ? 'guide.answers.safe' : 'guide.answers.danger')
      : question.kind === 'threat'
        ? t('guide.answers.threat', { move: list(question.answer.map(san)) })
        : question.answer.length === 0
          ? t(`guide.answers.${question.kind}None`)
          : t(`guide.answers.${question.kind}`, { squares: list(question.answer) });
  const feedback = answered === null ? null : answered ? `${t('guide.right')} ${answer}` : answer;
  useSpeak(sentences(feedback ? [feedback, t('guide.yourMove')] : [asked]), {
    channel: 'feedback',
  });

  return (
    <section
      ref={ref}
      aria-label={t('guide.title')}
      aria-live="polite"
      // The margin keeps the answer buttons above the phone's game and tab bars.
      className="flex scroll-mb-40 flex-col gap-2 rounded-2xl border border-accent bg-surface px-4 py-3 text-sm"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="font-semibold">{asked}</p>
        {feedback === null && (
          <button type="button" className="shrink-0 text-xs text-muted underline" onClick={onSkip}>
            {t('guide.skip')}
          </button>
        )}
      </div>
      {feedback !== null ? (
        <>
          <p className={answered ? 'font-semibold text-accent' : 'font-semibold'}>{feedback}</p>
          <p className="text-muted">{t('guide.yourMove')}</p>
        </>
      ) : (
        <>
          {pointsAtSquares(question) && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={button}
                onClick={() => onAnswer({ kind: 'squares', squares: [] })}
              >
                {t(`guide.nothing.${question.kind as 'attacked' | 'free'}`)}
              </button>
              <button
                type="button"
                className={primaryButton}
                disabled={picks.length === 0}
                onClick={() => onAnswer({ kind: 'squares', squares: [...picks] })}
              >
                {t('guide.done')}
              </button>
            </div>
          )}
          {question.kind === 'king' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={button}
                onClick={() => onAnswer({ kind: 'king', safe: true })}
              >
                {t('guide.safe')}
              </button>
              <button
                type="button"
                className={button}
                onClick={() => onAnswer({ kind: 'king', safe: false })}
              >
                {t('guide.danger')}
              </button>
            </div>
          )}
          {question.kind === 'threat' && (
            <div className="flex flex-wrap gap-2">
              {question.choices.map((move) => (
                <button
                  key={move}
                  type="button"
                  className={chip}
                  onClick={() => onAnswer({ kind: 'threat', san: move })}
                >
                  {san(move)}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
