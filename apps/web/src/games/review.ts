import {
  parsePgn,
  replay,
  type GameDetail,
  type MoveClass,
  type MoveNote,
  type PlayedMove,
  type Score,
} from '@sparring/shared';

export interface Review {
  startFen: string;
  moves: PlayedMove[];
  grades: Record<number, MoveClass>;
  notes: Record<number, MoveNote>;
}

export function reviewOf(game: GameDetail): Review | null {
  const parsed = parsePgn(game.pgn);
  if (!parsed) return null;
  const { moves } = replay(parsed.startFen, parsed.moves);
  const grades: Record<number, MoveClass> = {};
  const notes: Record<number, MoveNote> = {};
  for (const move of game.moves) {
    grades[move.ply] = move.classification;
    if (move.note) notes[move.ply] = move.note;
  }
  return { startFen: parsed.startFen, moves, grades, notes };
}

export const fenAt = (review: Review, ply: number) =>
  ply === 0 ? review.startFen : review.moves[ply - 1]!.fenAfter;

/** The engine's score of the position before `ply + 1`, from White's side. */
export function scoreAt(game: GameDetail, ply: number): Score | null {
  const move = game.moves.find((m) => m.ply === ply + 1);
  if (!move) return null;
  if (move.mate !== null) return { mate: move.mate };
  return move.evalCp === null ? null : { cp: move.evalCp };
}

export const moveNumber = (ply: number) => `${Math.ceil(ply / 2)}${ply % 2 === 1 ? '.' : '...'}`;

export const sanOf = (fen: string, uci: string) => replay(fen, [uci]).moves[0]!.san;
