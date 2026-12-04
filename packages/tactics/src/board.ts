import { Chess } from 'chess.js';

export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface Piece {
  type: PieceType;
  color: Color;
}
/** 0…63 with a1 = 0, b1 = 1 … h8 = 63. */
export type Square = number;
export interface Move {
  from: Square;
  to: Square;
  promotion?: PieceType;
}

export const opposite = (color: Color): Color => (color === 'w' ? 'b' : 'w');
export const fileOf = (square: Square) => square & 7;
export const rankOf = (square: Square) => square >> 3;
export const squareAt = (file: number, rank: number): Square => rank * 8 + file;
export const squareName = (square: Square) =>
  'abcdefgh'[fileOf(square)]! + String(rankOf(square) + 1);
export const parseSquare = (name: string): Square =>
  squareAt(name.charCodeAt(0) - 97, Number(name[1]) - 1);
export const distance = (a: Square, b: Square) =>
  Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

export function parseUciMove(uci: string): Move {
  const promotion = uci[4] as PieceType | undefined;
  return {
    from: parseSquare(uci.slice(0, 2)),
    to: parseSquare(uci.slice(2, 4)),
    ...(promotion && { promotion }),
  };
}

export const moveToUci = (move: Move) =>
  squareName(move.from) + squareName(move.to) + (move.promotion ?? '');

const KNIGHT_STEPS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];
const KING_STEPS = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];
const ORTHOGONAL = KING_STEPS.filter(([df, dr]) => df === 0 || dr === 0);
const DIAGONAL = KING_STEPS.filter(([df, dr]) => df !== 0 && dr !== 0);

function step(square: Square, df: number, dr: number): Square | null {
  const file = fileOf(square) + df;
  const rank = rankOf(square) + dr;
  return file < 0 || file > 7 || rank < 0 || rank > 7 ? null : squareAt(file, rank);
}

function direction(a: Square, b: Square): [number, number] | null {
  const df = fileOf(b) - fileOf(a);
  const dr = rankOf(b) - rankOf(a);
  if (a === b) return null;
  if (df === 0 || dr === 0 || Math.abs(df) === Math.abs(dr)) return [Math.sign(df), Math.sign(dr)];
  return null;
}

/** Squares strictly between two aligned squares; empty when they are not aligned. */
export function between(a: Square, b: Square): Square[] {
  const dir = direction(a, b);
  if (!dir) return [];
  const squares: Square[] = [];
  for (let s = step(a, ...dir); s !== null && s !== b; s = step(s, ...dir)) squares.push(s);
  return squares;
}

/** The whole board line through two aligned squares, edge to edge; empty when not aligned. */
export function ray(a: Square, b: Square): Square[] {
  const dir = direction(a, b);
  if (!dir) return [];
  const squares = [a];
  for (let s = step(a, ...dir); s !== null; s = step(s, ...dir)) squares.push(s);
  for (let s = step(a, -dir[0], -dir[1]); s !== null; s = step(s, -dir[0], -dir[1]))
    squares.push(s);
  return squares;
}

export function collinear(a: Square, b: Square, c: Square): boolean {
  const [ra, fa, rb, fb, rc, fc] = [
    rankOf(a),
    fileOf(a),
    rankOf(b),
    fileOf(b),
    rankOf(c),
    fileOf(c),
  ];
  return (
    (ra === rb && rb === rc) ||
    (fa === fb && fb === fc) ||
    (ra - fa === rb - fb && rb - fb === rc - fc) ||
    (ra + fa === rb + fb && rb + fb === rc + fc)
  );
}

/** A position with the attack queries the tagger and the coach facts need; moves come from chess.js. */
export class Board {
  private chessCache: Chess | null = null;
  private movesCache: Move[] | null = null;
  private pieceMapCache: [Square, Piece][] | null = null;
  private readonly attacksCache = new Map<Square, Square[]>();

  private constructor(
    private readonly squares: (Piece | null)[],
    readonly turn: Color,
    private readonly rest: string,
  ) {}

  static fromFen(fen: string): Board {
    const [placement = '', turn = 'w', ...rest] = fen.split(' ');
    const squares: (Piece | null)[] = Array.from({ length: 64 }, () => null);
    placement.split('/').forEach((row, i) => {
      let file = 0;
      for (const char of row) {
        if (/\d/.test(char)) {
          file += Number(char);
          continue;
        }
        const color: Color = char === char.toUpperCase() ? 'w' : 'b';
        squares[squareAt(file, 7 - i)] = { type: char.toLowerCase() as PieceType, color };
        file++;
      }
    });
    return new Board(squares, turn as Color, rest.join(' ') || '- - 0 1');
  }

  fen(): string {
    const rows: string[] = [];
    for (let rank = 7; rank >= 0; rank--) {
      let row = '';
      let empty = 0;
      for (let file = 0; file < 8; file++) {
        const piece = this.squares[squareAt(file, rank)];
        if (!piece) {
          empty++;
          continue;
        }
        if (empty) row += empty;
        empty = 0;
        row += piece.color === 'w' ? piece.type.toUpperCase() : piece.type;
      }
      rows.push(empty ? row + empty : row);
    }
    return `${rows.join('/')} ${this.turn} ${this.rest}`;
  }

  get epSquare(): Square | null {
    const ep = this.rest.split(' ')[1];
    return ep && ep !== '-' ? parseSquare(ep) : null;
  }

  pieceAt(square: Square): Piece | null {
    return this.squares[square] ?? null;
  }

  withoutPieceAt(square: Square): Board {
    const squares = [...this.squares];
    squares[square] = null;
    return new Board(squares, this.turn, this.rest);
  }

  pieceMap(): [Square, Piece][] {
    if (!this.pieceMapCache) {
      const map: [Square, Piece][] = [];
      this.squares.forEach((piece, square) => piece && map.push([square, piece]));
      this.pieceMapCache = map;
    }
    return this.pieceMapCache;
  }

  pieces(type: PieceType, color: Color): Square[] {
    return this.pieceMap()
      .filter(([, p]) => p.type === type && p.color === color)
      .map(([s]) => s);
  }

  king(color: Color): Square | null {
    return this.pieces('k', color)[0] ?? null;
  }

  /** Squares the piece on `square` attacks (for a pawn, its capture squares). */
  attacks(square: Square): Square[] {
    let squares = this.attacksCache.get(square);
    if (!squares) {
      squares = this.computeAttacks(square);
      this.attacksCache.set(square, squares);
    }
    return squares;
  }

  private computeAttacks(square: Square): Square[] {
    const piece = this.pieceAt(square);
    if (!piece) return [];
    const jumps = (steps: number[][]) =>
      steps.map(([df, dr]) => step(square, df!, dr!)).filter((s): s is Square => s !== null);
    const slide = (dirs: number[][]) => {
      const squares: Square[] = [];
      for (const [df, dr] of dirs) {
        for (let s = step(square, df!, dr!); s !== null; s = step(s, df!, dr!)) {
          squares.push(s);
          if (this.squares[s]) break;
        }
      }
      return squares;
    };
    switch (piece.type) {
      case 'p': {
        const dr = piece.color === 'w' ? 1 : -1;
        return jumps([
          [-1, dr],
          [1, dr],
        ]);
      }
      case 'n':
        return jumps(KNIGHT_STEPS);
      case 'k':
        return jumps(KING_STEPS);
      case 'b':
        return slide(DIAGONAL);
      case 'r':
        return slide(ORTHOGONAL);
      case 'q':
        return slide(KING_STEPS);
    }
  }

  attackers(color: Color, square: Square): Square[] {
    return this.pieceMap()
      .filter(([s, p]) => p.color === color && this.attacks(s).includes(square))
      .map(([s]) => s);
  }

  checkers(): Square[] {
    const king = this.king(this.turn);
    return king === null ? [] : this.attackers(opposite(this.turn), king);
  }

  isCheck(): boolean {
    return this.checkers().length > 0;
  }

  /** The line a pinned piece of `color` may move along, or null when it is not pinned to its king. */
  pin(color: Color, square: Square): Square[] | null {
    const king = this.king(color);
    if (king === null || king === square) return null;
    const dir = direction(king, square);
    if (!dir) return null;
    const diagonal = dir[0] !== 0 && dir[1] !== 0;
    for (let s = step(king, ...dir); s !== null; s = step(s, ...dir)) {
      if (s === square) continue;
      const piece = this.squares[s];
      if (!piece) continue;
      const slides =
        piece.color !== color && (piece.type === 'q' || piece.type === (diagonal ? 'b' : 'r'));
      if (!slides) return null;
      const blockers = between(king, s).filter((b) => b === square || this.squares[b]);
      return blockers.length === 1 && blockers[0] === square ? ray(king, s) : null;
    }
    return null;
  }

  isPinned(color: Color, square: Square): boolean {
    return this.pin(color, square) !== null;
  }

  private chess(): Chess {
    this.chessCache ??= new Chess(this.fen());
    return this.chessCache;
  }

  legalMoves(): Move[] {
    this.movesCache ??= this.chess()
      .moves({ verbose: true })
      .map((m) => ({
        from: parseSquare(m.from),
        to: parseSquare(m.to),
        ...(m.promotion && { promotion: m.promotion as PieceType }),
      }));
    return this.movesCache;
  }

  isLegal(move: Move): boolean {
    return this.legalMoves().some(
      (m) => m.from === move.from && m.to === move.to && m.promotion === move.promotion,
    );
  }

  /** Moves that follow the piece's movement rules, ignoring checks and pins. */
  pseudoLegalMovesFrom(square: Square): Move[] {
    const piece = this.pieceAt(square);
    if (!piece) return [];
    if (piece.type !== 'p') {
      return this.attacks(square)
        .filter((to) => this.squares[to]?.color !== piece.color)
        .map((to) => ({ from: square, to }));
    }
    const moves: Move[] = [];
    const dr = piece.color === 'w' ? 1 : -1;
    const one = step(square, 0, dr);
    if (one !== null && !this.squares[one]) {
      moves.push({ from: square, to: one });
      const home = piece.color === 'w' ? 1 : 6;
      const two = step(square, 0, 2 * dr);
      if (rankOf(square) === home && two !== null && !this.squares[two])
        moves.push({ from: square, to: two });
    }
    for (const to of this.attacks(square)) {
      if ((this.squares[to] && this.squares[to].color !== piece.color) || to === this.epSquare)
        moves.push({ from: square, to });
    }
    return moves;
  }

  isCheckmate(): boolean {
    return this.chess().isCheckmate();
  }

  isCapture(move: Move): boolean {
    if (this.squares[move.to]) return true;
    return this.squares[move.from]?.type === 'p' && move.to === this.epSquare;
  }

  play(move: Move): Board {
    const chess = new Chess(this.fen());
    chess.move({
      from: squareName(move.from),
      to: squareName(move.to),
      ...(move.promotion && { promotion: move.promotion }),
    });
    return Board.fromFen(chess.fen());
  }
}
