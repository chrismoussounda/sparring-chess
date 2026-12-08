import { Chess } from 'chess.js';
import { isDefended, isInBadSpot, pieceValue } from './attacks.js';
import { Board, opposite, parseSquare, squareName } from './board.js';
import { moveFacts, type PlacedPiece } from './facts.js';

/** Support levels: 3 warns about any lost material, 2 from a minor piece, 1 from a rook, 0 never. */
export type CoachSupport = 0 | 1 | 2 | 3;

export interface BlunderRisk {
  /** The opponent mates at once after the move. */
  mate: string | null;
  /** The mover's pieces left to be taken, most valuable first. */
  hanging: PlacedPiece[];
  /** Material the opponent wins back on the next move, minus what the move took. */
  loss: number;
  /** The lowest support level that warns about this move. */
  level: 1 | 2 | 3;
}

/** What the opponent wins by taking the piece: all of it when undefended, else the difference. */
function cost(board: Board, piece: PlacedPiece): number {
  const square = parseSquare(piece.square);
  const value = pieceValue(piece.piece);
  if (!isDefended(board, { type: piece.piece, color: piece.color }, square)) return value;
  const cheapest = Math.min(
    ...board
      .attackers(opposite(piece.color), square)
      .map((s) => board.pieceAt(s)!)
      .filter((p) => p.type !== 'k')
      .map((p) => pieceValue(p.type)),
  );
  return Number.isFinite(cheapest) ? Math.max(0, value - cheapest) : 0;
}

function mateInOne(fen: string): string | null {
  const chess = new Chess(fen);
  for (const move of chess.moves({ verbose: true })) {
    chess.move(move);
    const mate = chess.isCheckmate();
    chess.undo();
    if (mate) return move.san;
  }
  return null;
}

/** Whether a move gives away material or a mate in one, judged from the board alone. */
export function blunderRisk(fen: string, uci: string): BlunderRisk | null {
  const facts = moveFacts(fen, uci);
  if (!facts || facts.mate) return null;
  const chess = new Chess(fen);
  chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  const after = chess.fen();
  const mate = mateInOne(after);
  const board = Board.fromFen(after);
  // Pieces already hanging count too: leaving the queen attacked is the blunder beginners make most.
  const hanging = board
    .pieceMap()
    .filter(([s, p]) => p.color === facts.color && p.type !== 'k' && isInBadSpot(board, s))
    .map(([s, p]) => ({ square: squareName(s), piece: p.type, color: p.color }))
    .map((piece) => ({ piece, cost: cost(board, piece) }))
    .filter((h) => h.cost > 0)
    .sort((a, b) => b.cost - a.cost);
  const loss = (hanging[0]?.cost ?? 0) - facts.materialChange;
  if (!mate && loss < 1) return null;
  const level = mate || loss >= 5 ? 1 : loss >= 3 ? 2 : 3;
  return { mate, hanging: hanging.map((h) => h.piece), loss: Math.max(loss, 0), level };
}

export const warns = (risk: BlunderRisk | null, support: CoachSupport) =>
  risk !== null && support >= risk.level;
