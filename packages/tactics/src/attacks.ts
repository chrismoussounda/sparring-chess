import {
  opposite,
  type Board,
  type Color,
  type Piece,
  type PieceType,
  type Square,
} from './board.js';

export const VALUES: Record<Exclude<PieceType, 'k'>, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
export const KING_VALUES: Record<PieceType, number> = { ...VALUES, k: 99 };
export const RAY_PIECES: readonly PieceType[] = ['q', 'r', 'b'];

export const pieceValue = (type: PieceType) => (type === 'k' ? 0 : VALUES[type]);

export function materialCount(board: Board, color: Color): number {
  return board
    .pieceMap()
    .reduce((sum, [, p]) => (p.color === color ? sum + pieceValue(p.type) : sum), 0);
}

export function materialDiff(board: Board, color: Color): number {
  return materialCount(board, color) - materialCount(board, opposite(color));
}

/** Enemy pieces (of `pov`'s opponent) attacked by the piece on `from`. */
export function attackedOpponentSquares(
  board: Board,
  from: Square,
  pov: Color,
): { piece: Piece; square: Square }[] {
  return board.attacks(from).flatMap((square) => {
    const piece = board.pieceAt(square);
    return piece && piece.color !== pov ? [{ piece, square }] : [];
  });
}

/** Defended directly, or through an enemy slider that attacks it (an x-ray defence). */
export function isDefended(board: Board, piece: Piece, square: Square): boolean {
  if (board.attackers(piece.color, square).length > 0) return true;
  for (const attacker of board.attackers(opposite(piece.color), square)) {
    const type = board.pieceAt(attacker)?.type;
    if (type && RAY_PIECES.includes(type)) {
      if (board.withoutPieceAt(attacker).attackers(piece.color, square).length > 0) return true;
    }
  }
  return false;
}

export const isHanging = (board: Board, piece: Piece, square: Square) =>
  !isDefended(board, piece, square);

export function canBeTakenByLowerPiece(board: Board, piece: Piece, square: Square): boolean {
  return board.attackers(opposite(piece.color), square).some((s) => {
    const attacker = board.pieceAt(s);
    return attacker && attacker.type !== 'k' && pieceValue(attacker.type) < pieceValue(piece.type);
  });
}

/** Attacked and either undefended or attackable by a cheaper piece. */
export function isInBadSpot(board: Board, square: Square): boolean {
  const piece = board.pieceAt(square);
  if (!piece) return false;
  return (
    board.attackers(opposite(piece.color), square).length > 0 &&
    (isHanging(board, piece, square) || canBeTakenByLowerPiece(board, piece, square))
  );
}

/** A piece in a bad spot with no square to run to and nothing worth taking on the way. */
export function isTrapped(board: Board, square: Square): boolean {
  if (board.isCheck() || board.isPinned(board.turn, square)) return false;
  const piece = board.pieceAt(square);
  if (!piece || piece.type === 'p' || piece.type === 'k') return false;
  if (!isInBadSpot(board, square)) return false;
  for (const escape of board.legalMoves()) {
    if (escape.from !== square) continue;
    const capturing = board.pieceAt(escape.to);
    if (capturing && pieceValue(capturing.type) >= pieceValue(piece.type)) return false;
    if (!isInBadSpot(board.play(escape), escape.to)) return false;
  }
  return true;
}

export function attackerPieces(board: Board, color: Color, square: Square): Piece[] {
  return board
    .attackers(color, square)
    .map((s) => board.pieceAt(s))
    .filter((p): p is Piece => p !== null);
}
