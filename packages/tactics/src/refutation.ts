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
  const gains: number[] = [];
  for (const uci of pv.slice(0, mate ? MATE_PLIES : REFUTATION_PLIES + 1)) {
    try {
      played.push(chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }));
    } catch {
      break;
    }
    gains.push(materialDiff(Board.fromFen(chess.fen()), opponent) - start);
  }
  if (played.length === 0) return null;
  if (mate) return { line: played.map((m) => m.lan), wins: 'mate' };

  // The line stops as soon as it has won what it will win, plus a recapture on that square.
  const shown = gains.slice(0, REFUTATION_PLIES);
  const final = shown.at(-1)!;
  let cut = shown.findIndex((g) => g >= final) + 1;
  const next = played[cut];
  if (next?.captured && next.color !== opponent && next.to === played[cut - 1]!.to) cut++;
  const line = played.slice(0, cut);
  const gain = gains[cut - 1]!;
  if (gain < 1) return { line: line.map((m) => m.lan), wins: null };
  const taken = line
    .filter((m) => m.color === opponent && m.captured && m.captured !== 'k')
    .map((m) => m.captured as keyof typeof VALUES)
    .filter((piece) => VALUES[piece] <= gain + 1)
    .sort((a, b) => VALUES[b] - VALUES[a]);
  return { line: line.map((m) => m.lan), wins: taken[0] ?? 'material' };
}
