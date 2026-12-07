import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';

export type IllegalReason =
  | 'own-piece'
  | 'piece-move'
  | 'blocked'
  | 'pawn-forward'
  | 'pawn-blocked'
  | 'pawn-double'
  | 'pawn-capture-empty'
  | 'en-passant-late'
  | 'castle-rights'
  | 'castle-blocked'
  | 'castle-in-check'
  | 'castle-through-check'
  | 'king-into-check'
  | 'still-in-check'
  | 'pinned';

export interface IllegalMove {
  reason: IllegalReason;
  piece: PieceSymbol;
  /** The enemy piece behind a check or a pin, or the piece in the way. */
  by?: Square;
}

const FILES = 'abcdefgh';
const fileOf = (s: Square) => FILES.indexOf(s[0]!);
const rankOf = (s: Square) => Number(s[1]) - 1;
const at = (file: number, rank: number) => `${FILES[file]}${rank + 1}` as Square;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** First piece between `from` and `to` (both excluded) on a straight or diagonal line. */
function firstBetween(chess: Chess, from: Square, to: Square): Square | undefined {
  const df = Math.sign(fileOf(to) - fileOf(from));
  const dr = Math.sign(rankOf(to) - rankOf(from));
  let f = fileOf(from) + df;
  let r = rankOf(from) + dr;
  while (f !== fileOf(to) || r !== rankOf(to)) {
    const square = at(f, r);
    if (chess.get(square)) return square;
    f += df;
    r += dr;
  }
  return undefined;
}

function shape(piece: PieceSymbol, df: number, dr: number): boolean {
  const [x, y] = [Math.abs(df), Math.abs(dr)];
  switch (piece) {
    case 'n':
      return (x === 1 && y === 2) || (x === 2 && y === 1);
    case 'b':
      return x === y;
    case 'r':
      return x === 0 || y === 0;
    case 'q':
      return x === y || x === 0 || y === 0;
    case 'k':
      return Math.max(x, y) === 1;
    default:
      return false;
  }
}

function pawnReason(chess: Chess, from: Square, to: Square, color: Color): IllegalMove | null {
  const ahead = color === 'w' ? 1 : -1;
  const df = fileOf(to) - fileOf(from);
  const dr = rankOf(to) - rankOf(from);
  const target = chess.get(to);
  if (df === 0 && dr === ahead)
    return target ? { reason: 'pawn-blocked', piece: 'p', by: to } : null;
  if (df === 0 && dr === 2 * ahead) {
    if (rankOf(from) !== (color === 'w' ? 1 : 6)) return { reason: 'pawn-double', piece: 'p' };
    const step = at(fileOf(from), rankOf(from) + ahead);
    const by = chess.get(step) ? step : target ? to : undefined;
    return by ? { reason: 'pawn-blocked', piece: 'p', by } : null;
  }
  if (Math.abs(df) === 1 && dr === ahead) {
    if (target) return null;
    const beside = at(fileOf(to), rankOf(from));
    const pawn = chess.get(beside);
    const fifth = rankOf(from) === (color === 'w' ? 4 : 3);
    if (fifth && pawn?.type === 'p' && pawn.color !== color && chess.fen().split(' ')[3] !== to)
      return { reason: 'en-passant-late', piece: 'p', by: beside };
    return { reason: 'pawn-capture-empty', piece: 'p' };
  }
  return { reason: 'pawn-forward', piece: 'p' };
}

function castleReason(chess: Chess, from: Square, to: Square, color: Color): IllegalMove {
  const kingSide = fileOf(to) > fileOf(from);
  const rights = chess.getCastlingRights(color);
  if (!(kingSide ? rights.k : rights.q)) return { reason: 'castle-rights', piece: 'k' };
  const rank = rankOf(from);
  const rook = at(kingSide ? 7 : 0, rank);
  const by = firstBetween(chess, from, rook);
  if (by) return { reason: 'castle-blocked', piece: 'k', by };
  const enemy = other(color);
  if (chess.inCheck())
    return { reason: 'castle-in-check', piece: 'k', by: chess.attackers(from, enemy)[0] };
  const passed = at(fileOf(from) + (kingSide ? 1 : -1), rank);
  const attacker = chess.attackers(passed, enemy)[0] ?? chess.attackers(to, enemy)[0];
  return { reason: 'castle-through-check', piece: 'k', by: attacker };
}

/** The enemy pieces giving check to `color`'s king once the piece on `from` stands on `to`. */
function checkersAfter(chess: Chess, from: Square, to: Square, color: Color): Square[] {
  const board = new Chess(chess.fen(), { skipValidation: true });
  const piece = board.remove(from)!;
  board.remove(to);
  board.put(piece, to);
  const king = piece.type === 'k' ? to : board.findPiece({ type: 'k', color })[0];
  return king ? board.attackers(king, other(color)) : [];
}

/**
 * Why the side to move may not play `from`-`to`, for a sentence to a newcomer; null when the
 * move is legal or there is no piece of the side to move on `from`.
 */
export function whyIllegal(fen: string, from: string, to: string): IllegalMove | null {
  const chess = new Chess(fen);
  const [a, b] = [from as Square, to as Square];
  const piece = chess.get(a);
  const color = chess.turn();
  if (!piece || piece.color !== color || a === b) return null;
  if (chess.moves({ square: a, verbose: true }).some((m) => m.to === b)) return null;
  if (chess.get(b)?.color === color) return { reason: 'own-piece', piece: piece.type, by: b };
  const df = fileOf(b) - fileOf(a);
  const dr = rankOf(b) - rankOf(a);
  if (piece.type === 'p') {
    const reason = pawnReason(chess, a, b, color);
    if (reason) return reason;
  } else if (piece.type === 'k' && dr === 0 && Math.abs(df) === 2 && fileOf(a) === 4) {
    return castleReason(chess, a, b, color);
  } else if (!shape(piece.type, df, dr)) {
    return { reason: 'piece-move', piece: piece.type };
  } else if (piece.type !== 'n' && piece.type !== 'k') {
    const by = firstBetween(chess, a, b);
    if (by) return { reason: 'blocked', piece: piece.type, by };
  }
  const by = checkersAfter(chess, a, b, color)[0];
  if (piece.type === 'k') return { reason: 'king-into-check', piece: 'k', by };
  if (chess.inCheck()) return { reason: 'still-in-check', piece: piece.type, by };
  return { reason: 'pinned', piece: piece.type, by };
}
