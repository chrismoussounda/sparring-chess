import { Chess, type Square } from 'chess.js';
import type { Side } from '@sparring/shared';

const FILES = 'abcdefgh';
const square = (file: number, rank: number) => `${FILES[file]}${rank + 1}`;
const inside = (file: number, rank: number) => file >= 0 && file < 8 && rank >= 0 && rank < 8;

const STRAIGHT = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const DIAGONAL = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const KNIGHT = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const AROUND = [...STRAIGHT, ...DIAGONAL];

/**
 * Squares each piece of `side` could premove to. A line stops at the first piece, which stays a
 * target for a capture or a recapture, instead of chessground's lines that run through pieces.
 */
export function premoveDests(fen: string, side: Side): Map<string, string[]> {
  const chess = new Chess(fen);
  const color = side === 'white' ? 'w' : 'b';
  const occupied = (file: number, rank: number) => !!chess.get(square(file, rank) as Square);
  const dests = new Map<string, string[]>();
  chess.board().forEach((row, r) =>
    row.forEach((piece, file) => {
      if (piece?.color !== color) return;
      const rank = 7 - r;
      const to: string[] = [];
      const step = (df: number, dr: number) => {
        if (inside(file + df, rank + dr)) to.push(square(file + df, rank + dr));
      };
      const ray = (df: number, dr: number) => {
        for (let f = file + df, k = rank + dr; inside(f, k); f += df, k += dr) {
          to.push(square(f, k));
          if (occupied(f, k)) return;
        }
      };
      switch (piece.type) {
        case 'p': {
          const forward = color === 'w' ? 1 : -1;
          step(-1, forward);
          step(1, forward);
          if (inside(file, rank + forward) && !occupied(file, rank + forward)) {
            step(0, forward);
            const home = color === 'w' ? 1 : 6;
            if (rank === home && !occupied(file, rank + 2 * forward)) step(0, 2 * forward);
          }
          break;
        }
        case 'n':
          KNIGHT.forEach(([df, dr]) => step(df!, dr!));
          break;
        case 'b':
          DIAGONAL.forEach(([df, dr]) => ray(df!, dr!));
          break;
        case 'r':
          STRAIGHT.forEach(([df, dr]) => ray(df!, dr!));
          break;
        case 'q':
          AROUND.forEach(([df, dr]) => ray(df!, dr!));
          break;
        case 'k': {
          AROUND.forEach(([df, dr]) => step(df!, dr!));
          const rights = chess.getCastlingRights(color);
          const clear = (files: number[]) => files.every((f) => !occupied(f, rank));
          if (rights.k && clear([5, 6])) to.push(square(6, rank));
          if (rights.q && clear([1, 2, 3])) to.push(square(2, rank));
          break;
        }
      }
      if (to.length) dests.set(square(file, rank), to);
    }),
  );
  return dests;
}
