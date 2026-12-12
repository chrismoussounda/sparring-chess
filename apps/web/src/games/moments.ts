import { isError, type GameDetail, type Side } from '@sparring/shared';
import { fenAt, type Review } from './review.js';

/** The player's own moves worth a look: errors and noted moves. */
export function keyMoments(game: GameDetail, review: Review) {
  return game.moves.filter((m) => {
    const mover: Side = fenAt(review, m.ply - 1).split(' ')[1] === 'w' ? 'white' : 'black';
    return mover === game.myColor && (isError(m.classification) || m.note);
  });
}

/** Where a review starts: the player's first blunder, else first mistake, else first moment. */
export function firstMomentPly(game: GameDetail, review: Review): number | null {
  const moments = keyMoments(game, review);
  const first =
    moments.find((m) => m.classification === 'blunder') ??
    moments.find((m) => m.classification === 'mistake') ??
    moments[0];
  return first?.ply ?? null;
}
