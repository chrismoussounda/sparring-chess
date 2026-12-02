import type { Suggestion } from '@sparring/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';

const DIFFICULTY_COLORS = {
  easy: 'text-green-700 dark:text-green-400',
  medium: 'text-amber-700 dark:text-amber-300',
  advanced: 'text-red-600 dark:text-red-400',
} as const;

function Label({ suggestion }: { suggestion: Suggestion }) {
  const { t } = useTranslation();
  const idea =
    suggestion.kind === 'principle'
      ? t(`suggest.principle.${suggestion.principle ?? 'natural'}`)
      : t(`suggest.kind.${suggestion.kind}`);
  return (
    <span className="text-stone-500">
      {idea}
      {suggestion.difficulty && (
        <>
          {' · '}
          <span className={DIFFICULTY_COLORS[suggestion.difficulty]}>
            {t(`suggest.difficulty.${suggestion.difficulty}`)}
          </span>
        </>
      )}
    </span>
  );
}

/**
 * The near-best moves a player can find, the human best move first. Engine-only moves stay hidden
 * until asked for: they are not expected from the player.
 */
export function Suggestions({
  suggestions,
  played,
  className = '',
}: {
  suggestions: readonly Suggestion[];
  played: string;
  className?: string;
}) {
  const { t } = useTranslation();
  const san = useSan();
  const [showEngine, setShowEngine] = useState(false);
  const human = suggestions.filter((s) => s.kind !== 'engine-only');
  const engine = suggestions.filter((s) => s.kind === 'engine-only');
  if (suggestions.length === 0) return null;
  if (human[0]?.uci === played || engine.some((s) => s.uci === played)) return null;

  return (
    <div className={`flex flex-col gap-1 ${className}`} aria-label={t('suggest.label')}>
      {human.map((s, i) => (
        <p key={s.uci} className="flex flex-wrap items-baseline gap-x-2">
          <span>{t(i === 0 ? 'suggest.human' : 'suggest.also', { move: san(s.san) })}</span>
          <Label suggestion={s} />
        </p>
      ))}
      {engine.length > 0 &&
        (showEngine ? (
          <p className="text-stone-500">
            {human[0]
              ? t('suggest.engineNote', {
                  move: san(engine[0]!.san),
                  human: san(human[0].san),
                })
              : t('suggest.engineOnly', { move: san(engine[0]!.san) })}
          </p>
        ) : (
          <button
            type="button"
            className="self-start text-sky-700 underline dark:text-sky-300"
            onClick={() => setShowEngine(true)}
          >
            {t('suggest.showEngine')}
          </button>
        ))}
    </div>
  );
}
