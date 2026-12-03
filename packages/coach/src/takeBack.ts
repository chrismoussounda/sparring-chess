import { negateScore, scoreToCp, type MoveExplanation, type Score } from '@sparring/shared';
import { Chess, type Move } from 'chess.js';
import type { EngineLine, MoveReport } from './report.js';
import { lineToSan } from './san.js';

const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const REPLY_KINDS = new Set<MoveExplanation['kind']>(['mateAllowed', 'loses', 'allows']);
/** Taking back must cost the other side at least a pawn more than the engine's own answer. */
const FAILS_CP = 100;
const SHOWN_PLIES = 3;

export interface TakeBack {
  /** Position after the line's first move and the take-back, that first move's side to move. */
  fen: string;
  san: string;
}

/** Where the explanation's line starts, and its score for the side that plays its first move. */
export function lineStart(report: MoveReport, explanation: MoveExplanation) {
  return REPLY_KINDS.has(explanation.kind)
    ? { fen: report.fenAfter, score: negateScore(report.scoreAfter) }
    : { fen: report.fen, score: report.scoreBefore };
}

/**
 * The cheapest capture of the piece the line's first move puts on a square the other side can
 * take, when the line itself does not take it: the reader's first question is why not.
 */
export function takeBackOf(fen: string, line: readonly string[]): TakeBack | null {
  const [first, next] = line;
  if (!first) return null;
  const chess = new Chess(fen);
  let move: Move;
  try {
    move = chess.move(first);
  } catch {
    return null;
  }
  if (chess.isGameOver()) return null;
  const takes = chess.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
  if (takes.length === 0 || takes.some((m) => m.san === next)) return null;
  const take = takes.sort((a, b) => VALUES[a.piece]! - VALUES[b.piece]!)[0]!;
  chess.move(take);
  return { fen: chess.fen(), san: take.san };
}

/**
 * The take-back and the engine's answer to it, when that answer punishes it: a plain trade
 * scores about as well as `line`. Both scores are for the side that plays the line's first move.
 */
export function takeBackLine(
  take: TakeBack,
  lines: readonly EngineLine[],
  line: Score,
): string[] | null {
  const top = lines[0];
  if (!top) return null;
  const after = scoreToCp(top.score);
  if (after < FAILS_CP || after - scoreToCp(line) < FAILS_CP) return null;
  const answer = lineToSan(take.fen, top.moves.slice(0, SHOWN_PLIES));
  return answer.length > 0 ? [take.san, ...answer] : null;
}
