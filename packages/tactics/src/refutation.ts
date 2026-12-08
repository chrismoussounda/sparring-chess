import type { RefutationWin } from '@sparring/shared';
import { Chess, type Move } from 'chess.js';
import { VALUES, materialDiff } from './attacks.js';
import { Board } from './board.js';

/** Long enough for a fork or a pin to cash in, short enough to follow on a phone. */
export const REFUTATION_PLIES = 6;
const MATE_PLIES = 10;

export interface Refutation {
  line: string[];
  wins: RefutationWin | null;
}

/**
 * The opponent's best line after a blunder (`fen` has the opponent to move), cut once it has
 * made its point, and what it wins.
 */
export function refutation(fen: string, pv: readonly string[], mate: boolean): Refutation | null {
  const chess = new Chess(fen);
  const opponent = chess.turn();
  const start = materialDiff(Board.fromFen(fen), opponent);
  const played: Move[] = [];
  let lastChange = -1;
  for (const uci of pv.slice(0, mate ? MATE_PLIES : REFUTATION_PLIES + 1)) {
    let move: Move;
    try {
      move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    played.push(move);
    if (move.captured || move.promotion) lastChange = played.length - 1;
  }
  if (played.length === 0) return null;
  if (mate) return { line: played.map((m) => m.lan), wins: 'mate' };

  let cut = Math.max(1, Math.min(lastChange + 1, REFUTATION_PLIES));
  // A recapture right after the cut belongs to the same trade.
  const next = played[cut];
  if (next?.captured && next.color !== opponent) cut++;
  const line = played.slice(0, cut);

  const after = new Chess(fen);
  for (const move of line) after.move(move.lan);
  const gain = materialDiff(Board.fromFen(after.fen()), opponent) - start;
  if (gain < 1) return { line: line.map((m) => m.lan), wins: null };
  const taken = line
    .filter((m) => m.color === opponent && m.captured && m.captured !== 'k')
    .map((m) => m.captured as keyof typeof VALUES)
    .filter((piece) => VALUES[piece] <= gain + 1)
    .sort((a, b) => VALUES[b] - VALUES[a]);
  return { line: line.map((m) => m.lan), wins: taken[0] ?? 'material' };
}
