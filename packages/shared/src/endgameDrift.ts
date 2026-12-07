import { Chess, type Square } from 'chess.js';
import { keepsGoal, type EndgameLesson } from './endgames.js';
import {
  bestTablebaseMove,
  tablebaseOutcome,
  type TablebaseMove,
  type TablebasePosition,
} from './tablebase.js';

/**
 * Why a beginner's move is stopped before it counts: it stalemates, it lets the lone king catch
 * the pawn, it gives up the result some other way, or the mate gets much further away.
 */
export type EndgameDrift = 'stalemate' | 'caught' | 'slip' | 'slower';

/** Plies of mate a winning move may waste against the best one before the coach steps in. */
export const DRIFT_PLIES = 6;

/** Plies to mate; the local files give none, and their DTZ restarts at every pawn move. */
const mateIn = (move: TablebaseMove) =>
  move.checkmate ? 0 : move.dtm === null ? null : Math.abs(move.dtm);

/** Whether the side to move in `fen`, a bare king, can step into the square of a pawn. */
export function insideSquare(fen: string): boolean {
  const chess = new Chess(fen);
  const defender = chess.turn();
  const pieces = chess
    .board()
    .flat()
    .filter((p) => p !== null);
  const pawns = pieces.filter((p) => p.color !== defender && p.type === 'p');
  if (pawns.length === 0 || pieces.some((p) => p.color === defender && p.type !== 'k')) {
    return false;
  }
  const king = pieces.find((p) => p.color === defender && p.type === 'k')!.square;
  return pawns.some(({ square, color }) => {
    const rank = Number(square[1]);
    const start = color === 'w' ? 2 : 7;
    const steps = Math.abs((color === 'w' ? 8 : 1) - rank) - (rank === start ? 1 : 0);
    const promotion = `${square[0]}${color === 'w' ? 8 : 1}` as Square;
    return chebyshev(king, promotion) <= steps + 1;
  });
}

function chebyshev(a: string, b: string): number {
  return Math.max(
    Math.abs(a.charCodeAt(0) - b.charCodeAt(0)),
    Math.abs(Number(a[1]) - Number(b[1])),
  );
}

/**
 * The drift of move `uci` from `position`, which `after` is the result of, or null when the move
 * is fine. Moves the probe does not know are let through, as the trainer does.
 */
export function endgameDrift(
  { goal, finish }: Pick<EndgameLesson, 'goal' | 'finish'>,
  position: TablebasePosition,
  uci: string,
  after: string,
): EndgameDrift | null {
  const move = position.moves.find((m) => m.uci === uci);
  if (!move || move.category === 'unknown') return null;
  if (!keepsGoal(goal, move.category)) {
    if (move.stalemate) return 'stalemate';
    return insideSquare(after) ? 'caught' : 'slip';
  }
  // Mate distance only matters when the task ends in mate, not at a promotion or a bare king.
  if (finish !== 'mate') return null;
  const best = bestTablebaseMove(position);
  if (goal !== 'win' || move.checkmate || !best || tablebaseOutcome(best.category) !== 'win') {
    return null;
  }
  const played = mateIn(move);
  const fastest = mateIn(best);
  return played !== null && fastest !== null && played - fastest > DRIFT_PLIES ? 'slower' : null;
}
