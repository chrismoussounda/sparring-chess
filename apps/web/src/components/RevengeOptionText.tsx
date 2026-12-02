import type { RevengeOption } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { useSan } from '../i18n/useSan.js';
import { StatusChip } from './StatusChip.js';

/** "6…Ne7 against Dgggg", the game's date and how often the player made this kind of mistake. */
export function RevengeOptionText({ option }: { option: RevengeOption }) {
  const { t, i18n } = useTranslation();
  const san = useSan();
  const number = Math.ceil(option.ply / 2);
  const move = `${number}${option.ply % 2 === 1 ? '.' : '…'}${san(option.move)}`;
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
