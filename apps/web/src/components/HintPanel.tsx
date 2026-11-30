import { useTranslation } from 'react-i18next';
import type { Hint, HintLevel } from '../engine/hints.js';

interface Props {
  level: HintLevel;
  hint: Hint | null;
  used: number;
}

export function HintPanel({ level, hint, used }: Props) {
  const { t } = useTranslation();
  if (level === 0) return null;
  return (
    <div
      className="flex flex-col gap-1 rounded-md border border-amber-400 bg-amber-50 px-3 py-2 text-sm dark:border-amber-700 dark:bg-amber-950"
      aria-live="polite"
    >
      {hint ? (
        <>
          <p>{t(hint.tactic ? 'hints.tactic' : 'hints.quiet')}</p>
          {level >= 2 && <p>{t('hints.piece', { piece: t(`hints.pieces.${hint.piece}`) })}</p>}
          {level >= 3 && <p className="font-semibold">{t('hints.best', { san: hint.san })}</p>}
        </>
      ) : (
        <p className="text-stone-500">{t('hints.thinking')}</p>
      )}
      <p className="text-xs text-stone-500">{t('hints.used', { count: used })}</p>
    </div>
  );
}
