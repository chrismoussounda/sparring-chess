import type { GameOver, Side } from '@sparring/shared';
import { useTranslation } from 'react-i18next';
import { gameOverText } from '../play/gameOver.js';

export function GameOverLine({ over, color }: { over: GameOver; color: Side }) {
  const { t } = useTranslation();
  return <>{gameOverText(t, over, color)}</>;
}
