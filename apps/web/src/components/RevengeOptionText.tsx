import type { PitfallOption, RevengeOption } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { useShare } from '../i18n/useShare.js';
import { useSan } from '../i18n/useSan.js';
import { StatusChip } from './StatusChip.js';

function useMoveText() {
  const san = useSan();
  return (ply: number, move: string) =>
    `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}${san(move)}`;
}

/** "6…Ne7 against Dgggg", the game's date and how often the player made this kind of mistake. */
export function RevengeOptionText({ option }: { option: RevengeOption }) {
  const { t, i18n } = useTranslation();
  const move = useMoveText()(option.ply, option.move);
  return (
    <div className="flex min-w-0 flex-1 items-start gap-2">
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-sm font-medium">
          {t('revenge.option', { move, opponent: option.opponent })}
        </p>
        <p className="text-xs text-stone-500">
          {new Date(option.playedAt).toLocaleDateString(i18n.language, { dateStyle: 'medium' })}
          {' · '}
          {t('revenge.times', { count: option.timesSeen })}
          {option.due && ` · ${t('revenge.due')}`}
        </p>
      </div>
      <StatusChip status={option.status} />
    </div>
  );
}

/** "3.Bc4", how many players at the rating choose it and how often the player met it. */
export function PitfallOptionText({ option }: { option: PitfallOption }) {
  const { t } = useTranslation();
  const move = useMoveText()(option.ply, option.move);
  const share = useShare()(option.share);
  return (
    <div className="flex min-w-0 flex-1 items-start gap-2">
      <div className="min-w-0 flex-1 text-left">
        <p className="truncate text-sm font-medium">{move}</p>
        <p className="text-xs text-stone-500">
          {t('revenge.pitfall.share', { share, rating: option.rating })}
          {option.met > 0 && ` · ${t('revenge.pitfall.met', { count: option.met })}`}
        </p>
      </div>
      <StatusChip status={option.status} />
    </div>
  );
}
