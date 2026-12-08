import { MOVE_REASON_MAX } from '@sparring/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listenForQuestion, useQuestionVoice } from '../voice/asker.js';
import { MicButton } from './MicButton.js';

interface Props {
  reason: string;
  onChange: (reason: string) => void;
  /** The coach asks for the reason this move. */
  asked: boolean;
}

/** Why the player is about to play their move, said before playing it, for the coach to judge. */
export function ReasonField({ reason, onChange, asked }: Props) {
  const { t } = useTranslation();
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  // Not offered to the floating mic, which keeps sending spoken questions to "Ask the coach".
  const [hear] = useState(() => (text: string) => latest.current(text));
  const voice = useQuestionVoice();
  const listening = voice.listening === hear;
  const label = t('reason.label');

  return (
    <div className="flex flex-col gap-1">
      {asked && (
        <p className="text-sm font-semibold text-warn-ink" aria-live="polite">
          {t('reason.asked')}
        </p>
      )}
      <div className="relative flex min-w-0">
        <input
          type="text"
          value={reason}
          maxLength={MOVE_REASON_MAX}
          onChange={(e) => onChange(e.target.value)}
          placeholder={t('reason.placeholder')}
          aria-label={label}
          className={`min-w-0 flex-1 rounded-xl border bg-page py-2 pl-3 text-sm text-ink placeholder:text-muted ${asked ? 'border-warn-ink' : 'border-line'} ${voice.canListen ? 'pr-9' : 'pr-3'}`}
        />
        {voice.canListen && (
          <MicButton
            listening={listening}
            label={t('reason.byVoice')}
            onClick={() => listenForQuestion(hear)}
          />
        )}
      </div>
    </div>
  );
}
