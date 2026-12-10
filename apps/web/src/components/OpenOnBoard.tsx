import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { boardSearch } from '../game/boardLink.js';
import { button } from './ui.js';

/** Takes a position to the free board, where both sides can be moved and the coach asked. */
export function OpenOnBoard({ fen, className = '' }: { fen: string; className?: string }) {
  const { t } = useTranslation();
  return (
    <Link to="/board" search={boardSearch(fen)} className={`${button} text-center ${className}`}>
      {t('board.open')}
    </Link>
  );
}
