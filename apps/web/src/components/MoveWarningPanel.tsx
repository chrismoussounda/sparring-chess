import type { MoveWarning } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { sanOf } from '../games/review.js';
import { useDesktop } from '../hooks/useMedia.js';
import { useSan } from '../i18n/useSan.js';
import { sentences } from '../voice/spoken.js';
import { useSpeak } from '../voice/useSpeech.js';
import { CoachText } from './CoachText.js';
import { Sheet } from './Sheet.js';
import { button, primaryButton } from './ui.js';

export interface MoveWarningPanelProps {
  fen: string;
  warning: MoveWarning;
  onPlay: () => void;
  onBack: () => void;
}

/** The beginner coach's warning about a move that loses material or allows mate. */
export function MoveWarningPanel({ fen, warning, onPlay, onBack }: MoveWarningPanelProps) {
  const { t } = useTranslation();
  const san = useSan();
  const desktop = useDesktop();
  const move = san(sanOf(fen, warning.uci));
  const lost = warning.hanging[0];
  const line = warning.mate
    ? t('moveWarning.mate', { move, mate: san(warning.mate) })
    : lost
      ? t(`moveWarning.hanging.${lost.piece}`, { move, square: lost.square })
      : '';
  const question = t('moveWarning.question');
  useSpeak(sentences([line, question]), { channel: 'feedback' });

  const body = (
    <>
      <p>
        <CoachText text={line} fens={[fen]} />
      </p>
      <p className="font-semibold">{question}</p>
    </>
  );
  const buttons = (
    <div className="grid grid-cols-2 gap-2">
      <button type="button" className={button} onClick={onPlay}>
        {t('moveWarning.play')}
      </button>
      <button type="button" className={primaryButton} onClick={onBack}>
        {t('moveWarning.back')}
      </button>
    </div>
  );

  if (!desktop)
    return (
      <Sheet title={t('moveWarning.title')} onClose={onBack} footer={buttons}>
        <div className="flex flex-col gap-2">{body}</div>
      </Sheet>
    );
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-2 rounded-2xl border border-warn bg-surface px-4 py-3 text-sm"
    >
      <p className="font-semibold">{t('moveWarning.title')}</p>
      {body}
      {buttons}
    </section>
  );
}
