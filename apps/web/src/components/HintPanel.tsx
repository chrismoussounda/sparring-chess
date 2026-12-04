import { useTranslation } from 'react-i18next';
import type { Hint, HintLevel } from '../engine/hints.js';
import { useSan } from '../i18n/useSan.js';
import { useSpeak } from '../voice/useSpeech.js';

interface Props {
  level: HintLevel;
  hint: Hint | null;
  used: number;
}

export function HintPanel({ level, hint, used }: Props) {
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
      className="flex flex-col gap-1 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm dark:border-amber-700 dark:bg-amber-950"
      aria-live="polite"
    >
      {hint ? (
        <>
          <p>{lines[0]}</p>
          {level >= 2 && <p>{lines[1]}</p>}
          {level >= 3 && <p className="font-semibold">{lines[2]}</p>}
        </>
      ) : (
        <p className="text-stone-500">{t('hints.thinking')}</p>
      )}
      <p className="text-xs text-stone-500">{t('hints.used', { count: used })}</p>
    </div>
  );
}
