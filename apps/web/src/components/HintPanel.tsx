import { useTranslation } from 'react-i18next';
import type { Hint, HintLevel } from '../engine/hints.js';
import { CoachText } from './CoachText.js';
import { useSan } from '../i18n/useSan.js';
import { useSpeak } from '../voice/useSpeech.js';

interface Props {
  level: HintLevel;
  hint: Hint | null;
  fen: string;
  used: number;
}

export function HintPanel({ level, hint, fen, used }: Props) {
  const { t } = useTranslation();
  const san = useSan();
  const lines = hint
    ? [
        t(hint.tactic ? 'hints.tactic' : 'hints.quiet'),
        t('hints.piece', { piece: t(`hints.pieces.${hint.piece}`) }),
        t('hints.best', { san: san(hint.san) }),
      ]
    : [];
  useSpeak(level > 0 ? lines[Math.min(level, 3) - 1] : null, { channel: 'feedback' });
  if (level === 0) return null;
  return (
    <div
      className="flex flex-col gap-1 rounded-2xl bg-warn px-4 py-3 text-sm text-warn-ink"
      aria-live="polite"
    >
      {hint ? (
        <>
          <p>{lines[0]}</p>
          {level >= 2 && <p>{lines[1]}</p>}
          {level >= 3 && (
            <p className="font-semibold">
              <CoachText text={lines[2]!} fens={[fen]} />
            </p>
          )}
        </>
      ) : (
        <p className="text-muted">{t('hints.thinking')}</p>
      )}
      <p className="text-xs text-muted">{t('hints.used', { count: used })}</p>
    </div>
  );
}
