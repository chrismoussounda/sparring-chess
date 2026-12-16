import { isValidFen, START_FEN, type Side } from '@sparring/shared';

export interface BoardSearch {
  fen?: string;
  /** The side the board is seen from; the side to move when left out. */
  side?: Side;
  /** Opened from a finished puzzle, which the board offers to go back to. */
  back?: 'puzzle';
}

/** Where the free board starts for a link: a position that cannot be set up falls back to the opening. */
export function boardStart({ fen, side }: BoardSearch): {
  fen: string;
  bad: boolean;
  orientation: Side;
} {
  const ok = fen !== undefined && isValidFen(fen);
  const start = ok ? fen : START_FEN;
  return {
    fen: start,
    bad: fen !== undefined && !ok,
    orientation: side ?? (start.split(' ')[1] === 'b' ? 'black' : 'white'),
  };
}

/** The search of a link to the free board; the opening position needs none. */
export const boardSearch = (fen: string, side?: Side, back?: 'puzzle'): BoardSearch => ({
  ...(fen !== START_FEN && { fen, ...(side && { side }) }),
  ...(back && { back }),
});
