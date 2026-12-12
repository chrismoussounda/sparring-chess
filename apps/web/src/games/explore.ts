import { parseUci, type PlayedMove } from '@sparring/shared';
import { Chess } from 'chess.js';

export type ExploreKind = 'best' | 'after' | 'explain' | 'takeBack' | 'try';

/** A line played on the board away from the game: an engine line or the player's own moves. */
export interface Exploration {
  kind: ExploreKind;
  startFen: string;
  moves: PlayedMove[];
  /** Moves shown, 0 for the start position. */
  index: number;
}

/** Plays `ucis` from `fen` up to the first illegal move. */
export function lineOf(fen: string, ucis: readonly string[]): PlayedMove[] {
  const chess = new Chess(fen);
  const moves: PlayedMove[] = [];
  for (const uci of ucis) {
    try {
      const move = chess.move(parseUci(uci));
      moves.push({ san: move.san, uci, from: move.from, to: move.to, fenAfter: move.after });
    } catch {
      break;
    }
  }
  return moves;
}

/** Plays SAN moves from `fen` up to the first illegal move. */
export function sanLine(fen: string, sans: readonly string[]): PlayedMove[] {
  const chess = new Chess(fen);
  const moves: PlayedMove[] = [];
  for (const san of sans) {
    try {
      const move = chess.move(san);
      moves.push({
        san: move.san,
        uci: move.lan,
        from: move.from,
        to: move.to,
        fenAfter: move.after,
      });
    } catch {
      break;
    }
  }
  return moves;
}

export const exploredFen = (e: Exploration) =>
  e.index === 0 ? e.startFen : e.moves[e.index - 1]!.fenAfter;

/** Plays a move after the one shown, dropping the moves that followed it. */
export function playOn(e: Exploration, uci: string): Exploration | null {
  const [move] = lineOf(exploredFen(e), [uci]);
  if (!move) return null;
  return { ...e, moves: [...e.moves.slice(0, e.index), move], index: e.index + 1 };
}

/** A move on the review board: outside a try line it starts one from the position shown. */
export function tryMove(e: Exploration | null, fen: string, uci: string): Exploration | null {
  const from: Exploration =
    e?.kind === 'try' ? e : { kind: 'try', startFen: fen, moves: [], index: 0 };
  return playOn(from, uci);
}
