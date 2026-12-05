import type { GameStatus, Side } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

export function GameStatusLine({ status, turn }: { status: GameStatus; turn: Side }) {
  const { t } = useTranslation();
  const text =
    status.kind === 'checkmate'
      ? t(`status.checkmate.${status.winner}`)
      : status.kind === 'draw'
        ? t(`status.draw.${status.reason}`)
        : t(`status.toMove.${turn}`);
  return (
    <p className="rounded-xl bg-soft px-3 py-2 text-sm text-soft-ink" aria-live="polite">
      {text}
    </p>
  );
}
