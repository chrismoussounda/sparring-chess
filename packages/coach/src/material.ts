import { Chess, type Color } from 'chess.js';

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export interface Capture {
  type: string;
  square: string;
  /** Owner of the captured piece. */
  color: Color;
}

export function material(chess: Chess, side: Color): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (square) total += (square.color === side ? 1 : -1) * VALUES[square.type]!;
    }
  }
  return total;
}

export function materialAfter(fen: string, sans: readonly string[], side: Color): number {
  const chess = new Chess(fen);
  for (const san of sans) chess.move(san);
  return material(chess, side);
}

export function capturesOf(fen: string, sans: readonly string[]): Capture[] {
  const chess = new Chess(fen);
  return sans.flatMap((san) => {
    const move = chess.move(san);
    if (!move.captured) return [];
    const color: Color = move.color === 'w' ? 'b' : 'w';
    return [{ type: move.captured, square: move.to, color }];
  });
}

/** The one piece `side` lost once equal trades cancel out, if that is all that happened. */
export function lostPiece(captures: readonly Capture[], side: Color) {
  const gained = captures.filter((c) => c.color !== side).map((c) => c.type);
  const lost = captures.filter((c) => c.color === side);
  const left = lost.filter((c) => {
    const i = gained.indexOf(c.type);
    if (i < 0) return true;
    gained.splice(i, 1);
    return false;
  });
  return left.length === 1 && gained.length === 0
    ? { type: left[0]!.type, square: left[0]!.square }
    : null;
}
