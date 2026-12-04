import { Chess, validateFen, type Square } from 'chess.js';

export type Side = 'white' | 'black';

export type GameStatus =
  | { kind: 'playing' }
  | { kind: 'checkmate'; winner: Side }
  | { kind: 'draw'; reason: 'stalemate' | 'insufficient-material' | 'threefold' | 'fifty-move' };

export interface PlayedMove {
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenAfter: string;
}

export const sideOf = (color: 'w' | 'b'): Side => (color === 'w' ? 'white' : 'black');

export function parseUci(uci: string) {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

/** Halfmove and fullmove counters don't change the evaluation. */
export const positionKey = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

export function replay(startFen: string, uciMoves: readonly string[]) {
  const chess = new Chess(startFen);
  const moves: PlayedMove[] = uciMoves.map((uci) => {
    const move = chess.move(parseUci(uci));
    return { san: move.san, uci, from: move.from, to: move.to, fenAfter: move.after };
  });
  return { chess, moves };
}

export function legalDests(chess: Chess): Map<Square, Square[]> {
  const dests = new Map<Square, Square[]>();
  for (const move of chess.moves({ verbose: true })) {
    const targets = dests.get(move.from);
    if (targets) {
      if (!targets.includes(move.to)) targets.push(move.to);
    } else {
      dests.set(move.from, [move.to]);
    }
  }
  return dests;
}

export function isPromotionMove(chess: Chess, from: Square, to: Square): boolean {
  return chess.moves({ square: from, verbose: true }).some((m) => m.to === to && !!m.promotion);
}

/**
 * Whether a move made on the board is `expected` (UCI). A tap on the board names no promotion
 * piece and matches any; a spoken one ("e8 knight") must be the expected piece.
 */
export function sameMove(expected: string, from: string, to: string, promotion?: string): boolean {
  return (
    expected.slice(0, 4) === from + to && (!promotion || !expected[4] || expected[4] === promotion)
  );
}

export function gameStatus(chess: Chess): GameStatus {
  if (chess.isCheckmate())
    return { kind: 'checkmate', winner: sideOf(chess.turn() === 'w' ? 'b' : 'w') };
  if (chess.isStalemate()) return { kind: 'draw', reason: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { kind: 'draw', reason: 'insufficient-material' };
  if (chess.isThreefoldRepetition()) return { kind: 'draw', reason: 'threefold' };
  if (chess.isDrawByFiftyMoves()) return { kind: 'draw', reason: 'fifty-move' };
  return { kind: 'playing' };
}

export function resultOf(status: GameStatus): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (status.kind === 'checkmate') return status.winner === 'white' ? '1-0' : '0-1';
  if (status.kind === 'draw') return '1/2-1/2';
  return '*';
}

/** Whether `fen` is a legal position: well formed, and the side that just moved is not left in check. */
export function isValidFen(fen: string): boolean {
  if (!validateFen(fen).ok) return false;
  const chess = new Chess(fen);
  const waiting = chess.turn() === 'w' ? 'b' : 'w';
  const [king] = chess.findPiece({ type: 'k', color: waiting });
  // Touching kings show up here too: each king attacks the other.
  return king !== undefined && !chess.isAttacked(king, chess.turn());
}

/** Whether `side` could still mate by any legal sequence: decides the result when the other side flags. */
export function hasMatingMaterial(chess: Chess, side: Side): boolean {
  const color = side === 'white' ? 'w' : 'b';
  const pieces = chess
    .board()
    .flat()
    .filter((p): p is NonNullable<typeof p> => p !== null && p.type !== 'k');
  const own = pieces.filter((p) => p.color === color);
  const theirs = pieces.filter((p) => p.color !== color);
  if (own.some((p) => p.type === 'p' || p.type === 'r' || p.type === 'q')) return true;
  if (own.length === 0) return false;
  if (own.every((p) => p.type === 'b')) {
    const shade = chess.squareColor(own[0]!.square);
    if (own.some((p) => chess.squareColor(p.square) !== shade)) return true;
    // Bishops on one colour only mate when something can block a square of the other colour.
    return theirs.some((p) => p.type !== 'b' || chess.squareColor(p.square) !== shade);
  }
  // A lone knight can only mate when the opponent has material to block its own king.
  return own.length >= 2 || theirs.length > 0;
}

/** A Lichess puzzle starts before the opponent's move: play it, so the player starts on their turn. */
export function lichessStart(fen: string, moves: readonly string[]) {
  const [first, ...line] = moves;
  const chess = new Chess(fen);
  chess.move(parseUci(first!));
  return { fen: chess.fen(), lastMove: first!, line };
}
