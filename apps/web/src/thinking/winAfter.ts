import { winPercent } from '@sparring/shared';
import { Chess } from 'chess.js';
import { browserEngine } from '../engine/worker.js';

const DEPTH = 14;

/** Win chances of the side that just moved, from the reply's best line. */
export async function winAfter(fen: string): Promise<number | null> {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return 100;
  if (chess.isGameOver()) return 50;
  const analysis = await browserEngine().analyse(fen, { limit: { depth: DEPTH }, multiPv: 1 });
  const top = analysis?.lines[0];
  return top ? 100 - winPercent(top.score) : null;
}
