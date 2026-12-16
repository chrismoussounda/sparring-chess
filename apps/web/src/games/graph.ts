import type { MoveReview, MoveView, Side } from '@sparring/shared';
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

/**
 * The same curve from the coach's live reviews of a game being played, which grade only the
 * player's moves: the position after an opponent's move is read from the next review's winBefore.
 * `from` is the ply the curve starts at and `first` the side to move there.
 */
export function liveCurve(
  reviews: readonly MoveReview[],
  from: number,
  plies: number,
  first: Side,
): number[] {
  const byPly = new Map(reviews.map((r) => [r.ply, r]));
  const sideAt = (i: number): Side => ((i % 2 === 0) === (first === 'white') ? 'white' : 'black');
  const white = (win: number, side: Side) => (side === 'white' ? win : 100 - win);
  const curve: number[] = [];
  for (let i = 0; i <= plies; i++) {
    const next = byPly.get(from + i + 1);
    const played = byPly.get(from + i);
    curve.push(
      next
        ? white(next.winBefore, sideAt(i))
        : played
          ? white(played.winAfter, sideAt(i - 1))
          : (curve[i - 1] ?? 50),
    );
  }
  return curve;
}
