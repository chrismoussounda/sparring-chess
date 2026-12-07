import type { GameSnapshot } from '@sparring/shared';

export function opponentPgnName({ personality, rating, imitate }: GameSnapshot): string {
  if (imitate) return `${imitate.displayName} (Maia ${rating})`;
  if (personality === 'full') return 'Stockfish';
  return `${personality === 'human' ? 'Maia' : 'Stockfish'} ${rating}`;
}
