import type { PlayedMove } from '@sparring/shared';

export const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'}`;

/** Ply of the move to play in `fen`, counted like a game's from 1 for White's first move. */
export function fenPly(fen: string) {
  const [, turn, , , , fullmove = '1'] = fen.split(' ');
  return (Number(fullmove) - 1) * 2 + (turn === 'b' ? 2 : 1);
}

export function moveLabel(
  moves: readonly Pick<PlayedMove, 'san'>[],
  ply: number,
  startFen: string,
  san: (s: string) => string,
) {
  const move = moves[ply - 1];
  if (!move) return '';
  const [, turn, , , , fullmove = '1'] = startFen.split(' ');
  const index = ply - 1 + (turn === 'b' ? 1 : 0);
  const number = Number(fullmove) + Math.floor(index / 2);
  return index % 2 === 0 ? `${number}. ${san(move.san)}` : `${number}… ${san(move.san)}`;
}
