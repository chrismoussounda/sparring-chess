import { useSan } from './useSan.js';

/** "6…Ne7": the move number and the move in the player's language. */
export function useMoveText() {
  const san = useSan();
  return (ply: number, move: string) =>
    `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '…'}${san(move)}`;
}
