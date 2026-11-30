import { Chess, type Square } from 'chess.js';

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
