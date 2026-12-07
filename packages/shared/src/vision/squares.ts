export const FILES = 'abcdefgh';

export const SQUARES: readonly string[] = Array.from(
  { length: 64 },
  (_, i) => FILES[i % 8]! + String(Math.floor(i / 8) + 1),
);

export type SquareColour = 'light' | 'dark';

const fileOf = (square: string) => FILES.indexOf(square[0]!);
const rankOf = (square: string) => Number(square[1]) - 1;

export const squareColour = (square: string): SquareColour =>
  (fileOf(square) + rankOf(square)) % 2 === 0 ? 'dark' : 'light';

const at = (file: number, rank: number) =>
  file >= 0 && file < 8 && rank >= 0 && rank < 8 ? FILES[file]! + String(rank + 1) : null;

export type Rider = 'n' | 'b' | 'r';

const JUMPS: Record<Rider, readonly (readonly [number, number])[]> = {
  n: [
    [1, 2],
    [2, 1],
    [2, -1],
    [1, -2],
    [-1, -2],
    [-2, -1],
    [-2, 1],
    [-1, 2],
  ],
  b: [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ],
  r: [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ],
};

/** A lone piece's moves on a board holding only `blockers`, which it may capture. */
export function riderMoves(piece: Rider, from: string, blockers: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const [df, dr] of JUMPS[piece]) {
    let file = fileOf(from) + df;
    let rank = rankOf(from) + dr;
    for (let square = at(file, rank); square; square = at(file, rank)) {
      out.push(square);
      if (piece === 'n' || blockers.has(square)) break;
      file += df;
      rank += dr;
    }
  }
  return out;
}

/** Fewest moves to take every target (pawns that never move), or null when some can't be reached. */
export function fewestMoves(piece: Rider, from: string, targets: readonly string[]): number | null {
  const full = (1 << targets.length) - 1;
  const key = (square: string, taken: number) => `${square}:${taken}`;
  const start = targets.reduce((taken, t, i) => (t === from ? taken | (1 << i) : taken), 0);
  let frontier: [string, number][] = [[from, start]];
  const seen = new Set([key(from, start)]);
  for (let moves = 0; frontier.length > 0; moves++) {
    const next: [string, number][] = [];
    for (const [square, taken] of frontier) {
      if (taken === full) return moves;
      const left = new Set(targets.filter((_, i) => !(taken & (1 << i))));
      for (const to of riderMoves(piece, square, left)) {
        const i = targets.indexOf(to);
        const after = i >= 0 && left.has(to) ? taken | (1 << i) : taken;
        if (seen.has(key(to, after))) continue;
        seen.add(key(to, after));
        next.push([to, after]);
      }
    }
    frontier = next;
  }
  return null;
}

/** A FEN placement field for a few pieces on an otherwise empty board. */
export function placement(pieces: ReadonlyMap<string, string>): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = pieces.get(at(file, rank)!);
      if (!piece) {
        empty++;
        continue;
      }
      if (empty) row += String(empty);
      empty = 0;
      row += piece;
    }
    rows.push(row + (empty ? String(empty) : ''));
  }
  return rows.join('/');
}
