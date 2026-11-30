import { Chess } from 'chess.js';
import { isDefended, isInBadSpot, materialCount, pieceValue } from './attacks.js';
import {
  Board,
  distance,
  fileOf,
  opposite,
  parseUciMove,
  rankOf,
  squareName,
  type Color,
  type PieceType,
  type Square,
} from './board.js';

export interface PlacedPiece {
  square: string;
  piece: PieceType;
  color: Color;
}

export interface KingSafety {
  square: string | null;
  castled: boolean;
  /** Own pawns on the three squares in front of the king (one or two ranks ahead). */
  pawnShield: number;
  /** Files next to and under the king with no own pawn. */
  openFiles: string[];
  /** Enemy pieces attacking the king or a square next to it. */
  attackers: PlacedPiece[];
}

export interface PositionFacts {
  turn: Color;
  inCheck: boolean;
  material: { w: number; b: number };
  /** Pieces that are attacked and either undefended or attackable by a cheaper piece. */
  hanging: PlacedPiece[];
  /** Pieces (not pawns or kings) that nothing defends. */
  loose: PlacedPiece[];
  /** Forcing moves for the side to move, in SAN. */
  checks: string[];
  captures: string[];
  /** Moves that attack an enemy piece that would then be in a bad spot. */
  threats: string[];
  kings: Record<Color, KingSafety>;
}

const place = (board: Board, square: Square): PlacedPiece => {
  const piece = board.pieceAt(square)!;
  return { square: squareName(square), piece: piece.type, color: piece.color };
};

function kingSafety(board: Board, color: Color): KingSafety {
  const king = board.king(color);
  if (king === null)
    return { square: null, castled: false, pawnShield: 0, openFiles: [], attackers: [] };
  const forward = color === 'w' ? 1 : -1;
  const files = [fileOf(king) - 1, fileOf(king), fileOf(king) + 1].filter((f) => f >= 0 && f < 8);
  const ownPawns = board.pieces('p', color);
  const pawnShield = ownPawns.filter(
    (s) =>
      files.includes(fileOf(s)) &&
      (rankOf(s) - rankOf(king)) * forward >= 1 &&
      (rankOf(s) - rankOf(king)) * forward <= 2,
  ).length;
  const openFiles = files
    .filter((f) => !ownPawns.some((s) => fileOf(s) === f))
    .map((f) => 'abcdefgh'[f]!);
  const zone = Array.from({ length: 64 }, (_, s) => s).filter((s) => distance(s, king) <= 1);
  const attackers = new Set<Square>();
  for (const square of zone) {
    for (const a of board.attackers(opposite(color), square)) attackers.add(a);
  }
  const homeRank = color === 'w' ? 0 : 7;
  return {
    square: squareName(king),
    castled: rankOf(king) === homeRank && (fileOf(king) >= 6 || fileOf(king) <= 2),
    pawnShield,
    openFiles,
    attackers: [...attackers].map((s) => place(board, s)),
  };
}

export function positionFacts(fen: string): PositionFacts {
  const board = Board.fromFen(fen);
  const chess = new Chess(fen);
  const hanging: PlacedPiece[] = [];
  const loose: PlacedPiece[] = [];
  for (const [square, piece] of board.pieceMap()) {
    if (piece.type === 'k') continue;
    if (isInBadSpot(board, square)) hanging.push(place(board, square));
    if (piece.type !== 'p' && !isDefended(board, piece, square)) loose.push(place(board, square));
  }

  const checks: string[] = [];
  const captures: string[] = [];
  const threats: string[] = [];
  for (const move of chess.moves({ verbose: true })) {
    if (move.san.includes('+') || move.san.includes('#')) checks.push(move.san);
    if (move.isCapture() || move.isEnPassant()) captures.push(move.san);
    const after = Board.fromFen(move.after);
    const to = parseUciMove(move.lan).to;
    const attacksPiece = after.attacks(to).some((target) => {
      const victim = after.pieceAt(target);
      if (!victim || victim.color === board.turn) return false;
      if (victim.type === 'k') return false;
      const mover = after.pieceAt(to)!;
      return (
        pieceValue(victim.type) > pieceValue(mover.type) ||
        (isInBadSpot(after, target) && !after.attackers(opposite(board.turn), to).length)
      );
    });
    if (attacksPiece && !captures.includes(move.san)) threats.push(move.san);
  }

  return {
    turn: board.turn,
    inCheck: board.isCheck(),
    material: { w: materialCount(board, 'w'), b: materialCount(board, 'b') },
    hanging,
    loose,
    checks,
    captures,
    threats,
    kings: { w: kingSafety(board, 'w'), b: kingSafety(board, 'b') },
  };
}

export interface MoveFacts {
  san: string;
  uci: string;
  piece: PieceType;
  color: Color;
  captured: PieceType | null;
  check: boolean;
  mate: boolean;
  /** Material the mover gained (positive) or gave (negative) with this move alone. */
  materialChange: number;
  /** Enemy pieces the moved piece attacks after the move. */
  attacks: PlacedPiece[];
  /** The mover's pieces in a bad spot after the move that were not before (the moved piece included). */
  leftHanging: PlacedPiece[];
  /** Enemy pieces in a bad spot after the move that were not before. */
  createdTargets: PlacedPiece[];
}

export function moveFacts(fen: string, uci: string): MoveFacts | null {
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  const before = Board.fromFen(fen);
  const after = Board.fromFen(move.after);
  const mover = before.turn;
  const { to } = parseUciMove(uci);
  const badBefore = new Set(
    before
      .pieceMap()
      .filter(([s, p]) => p.type !== 'k' && isInBadSpot(before, s))
      .map(([s]) => s),
  );
  const { from } = parseUciMove(uci);
  const wasBad = (square: Square, color: Color) =>
    badBefore.has(color === mover && square === to ? from : square);
  const newlyBad = (color: Color) =>
    after
      .pieceMap()
      .filter(
        ([s, p]) =>
          p.color === color && p.type !== 'k' && isInBadSpot(after, s) && !wasBad(s, color),
      )
      .map(([s]) => place(after, s));

  return {
    san: move.san,
    uci,
    piece: move.piece,
    color: mover,
    captured: move.captured ?? null,
    check: chess.inCheck(),
    mate: chess.isCheckmate(),
    materialChange:
      (move.captured ? pieceValue(move.captured) : 0) +
      (move.promotion ? pieceValue(move.promotion) - 1 : 0),
    attacks: after
      .attacks(to)
      .filter((s) => {
        const p = after.pieceAt(s);
        return p && p.color !== mover;
      })
      .map((s) => place(after, s)),
    leftHanging: newlyBad(mover),
    createdTargets: newlyBad(opposite(mover)),
  };
}
