import type { GameListItem } from '@sparring/shared';

export type Outcome = 'win' | 'loss' | 'draw';

export function outcomeOf(game: Pick<GameListItem, 'result' | 'myColor'>): Outcome {
  if (game.result === '1/2-1/2') return 'draw';
  return (game.result === '1-0') === (game.myColor === 'white') ? 'win' : 'loss';
}
