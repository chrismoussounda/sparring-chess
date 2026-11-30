import type { GameOver, Side } from '@sparring/shared';
import { useTranslation } from 'react-i18next';

export function GameOverLine({ over, color }: { over: GameOver; color: Side }) {
  const { t } = useTranslation();
  if (over.result === '1/2-1/2') return <>{t(`game.over.draw.${over.reason}`)}</>;
  const won = (over.result === '1-0') === (color === 'white');
  return <>{t(`game.over.${over.reason}.${won ? 'win' : 'loss'}`)}</>;
}
