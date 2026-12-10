import { isValidFen, START_FEN, type Side } from '@sparring/shared';

/** Where the free board starts for a `?fen=` link: a position that cannot be set up falls back to the opening. */
export function boardStart(fen: string | undefined): {
  fen: string;
  bad: boolean;
  orientation: Side;
} {
  const ok = fen !== undefined && isValidFen(fen);
  const start = ok ? fen : START_FEN;
  return {
    fen: start,
    bad: fen !== undefined && !ok,
    orientation: start.split(' ')[1] === 'b' ? 'black' : 'white',
  };
}

/** The search of a link to the free board; the opening position needs none. */
export const boardSearch = (fen: string): { fen?: string } => (fen === START_FEN ? {} : { fen });
