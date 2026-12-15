import type { RefutationWin } from '@sparring/shared';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { CoachText } from './CoachText.js';
import { button } from './ui.js';

export interface ExplainPanelProps {
  fen: string;
  move: string;
  reply: string;
  wins: RefutationWin | null;
  onBack: () => void;
}

/** Why the blunder being taken back lost, while its refutation plays on the board. */
export function ExplainPanel({ fen, move, reply, wins, onBack }: ExplainPanelProps) {
  const { t } = useTranslation();
  const san = useSan();
  const text = t(`blunderExplain.wins.${wins ?? 'none'}`, { move: san(move), reply: san(reply) });
  useSpeak(sentences([text]), { channel: 'feedback' });
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  return (
    <section
      ref={ref}
      aria-live="polite"
      // The margin keeps the button above the phone's game and tab bars.
      className="flex scroll-mb-40 flex-col gap-2 rounded-2xl border border-danger bg-surface px-4 py-3 text-sm"
    >
      <p className="font-semibold">{t('blunderExplain.title')}</p>
      <p className="font-semibold">
        <CoachText text={text} fens={[fen]} />
      </p>
      <p className="text-muted">{t('blunderExplain.watch')}</p>
      <button type="button" className={`${button} self-start`} onClick={onBack}>
        {t('blunderExplain.back')}
      </button>
    </section>
  );
}
