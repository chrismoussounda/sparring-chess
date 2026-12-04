import type { GameOver, Side } from '@sparring/shared';
import type { TFunction } from 'i18next';

export function gameOverText(t: TFunction, over: GameOver, color: Side): string {
  if (over.result === '1/2-1/2') return t(`game.over.draw.${over.reason}`);
  const won = (over.result === '1-0') === (color === 'white');
  return t(`game.over.${over.reason}.${won ? 'win' : 'loss'}`);
}
