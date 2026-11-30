import { scoreToCp, type Analysis } from '@sparring/shared';
import { Chess, type PieceSymbol, type Square } from 'chess.js';

export type HintLevel = 0 | 1 | 2 | 3;

export interface Hint {
  tactic: boolean;
  from: Square;
  to: Square;
  piece: PieceSymbol;
  san: string;
}

/** A clearly better best line than the second one means the position asks for something concrete. */
const TACTIC_GAP_CP = 150;

export function buildHint(fen: string, analysis: Analysis): Hint | null {
  const [best, second] = analysis.lines;
  const uci = best?.pv[0];
  if (!best || !uci) return null;
  const chess = new Chess(fen);
  let move;
  try {
    move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
  const forcing = move.isCapture() || move.san.includes('+') || move.san.includes('#');
  const winsMate = 'mate' in best.score && best.score.mate > 0;
  const gap = second ? scoreToCp(best.score) - scoreToCp(second.score) : 0;
  return {
    tactic: forcing || winsMate || gap >= TACTIC_GAP_CP,
    from: move.from,
    to: move.to,
    piece: move.piece,
    san: move.san,
  };
}
