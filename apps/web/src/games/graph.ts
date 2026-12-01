import type { MoveView } from '@sparring/shared';
import { fenAt, type Review } from './review.js';

/** White's winning chances (0–100) after each ply, ply 0 being the start. */
export function whiteCurve(moves: readonly MoveView[], review: Review): number[] {
  const byPly = new Map(moves.map((m) => [m.ply, m]));
  const white = (ply: number, win: number) =>
    fenAt(review, ply - 1).split(' ')[1] === 'w' ? win : 100 - win;
  const first = byPly.get(1);
  const curve = [first ? white(1, first.winBefore) : 50];
  for (let ply = 1; ply <= review.moves.length; ply++) {
    const move = byPly.get(ply);
    curve.push(move ? white(ply, move.winAfter) : curve[ply - 1]!);
  }
  return curve;
}
