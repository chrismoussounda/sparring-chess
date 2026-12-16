import type { Side } from '@sparring/shared';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { boardSearch } from '../game/boardLink.js';
import { button } from './ui.js';

/** Takes a position to the free board, where both sides can be moved and the coach asked. */
export function OpenOnBoard({
  fen,
  side,
  back,
  onOpen,
  className = '',
}: {
  fen: string;
  /** The player's side, to see the board as they did. */
  side?: Side;
  back?: 'puzzle';
  onOpen?: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <Link
      to="/board"
      search={boardSearch(fen, side, back)}
      onClick={onOpen}
      className={`${button} text-center ${className}`}
    >
      {t('board.open')}
    </Link>
  );
}
