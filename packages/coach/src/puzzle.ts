import {
  WIN_DROP,
  keepsResult,
  parseUci,
  winPercent,
  type PuzzleData,
  type PuzzleGoal,
  type PuzzleMove,
} from '@sparring/shared';
import { Chess } from 'chess.js';
import { material } from './material.js';
import type { EngineLine } from './report.js';

const MAX_STEPS = 4;
const MAX_MATE = 4;
const LOST_WIN = 20;
const WON_WIN = 95;
const WINNING_WIN = 70;
const EQUAL_WIN = 30;

export type LinesAt = (fen: string) => Promise<readonly EngineLine[]>;

const round = (n: number) => Math.round(n * 10) / 10;

const movesOf = (lines: readonly EngineLine[]): PuzzleMove[] =>
  lines.flatMap((l) => (l.moves[0] ? [{ uci: l.moves[0], win: round(winPercent(l.score)) }] : []));

const mateOf = (line: EngineLine | undefined) =>
  line && 'mate' in line.score && line.score.mate > 0 ? line.score.mate : null;

// lichess-puzzler keeps a later move only when it is the only good one; ours: any other is a mistake.
function forced(lines: readonly EngineLine[]) {
  const [best, second] = lines;
  if (!best) return false;
  return !second || winPercent(best.score) - winPercent(second.score) >= WIN_DROP.mistake;
}

function goalOf(bestWin: number, gain: number, mating: boolean): PuzzleGoal {
  if (mating) return 'mate';
  if (gain >= 1) return 'material';
  if (bestWin >= WON_WIN) return 'win';
  if (bestWin >= WINNING_WIN) return 'advantage';
  if (bestWin >= EQUAL_WIN) return 'equality';
  return 'defend';
}

/**
 * Builds a mistake puzzle from the engine's lines before the move: the line stops once the gain
 * is in, that is at the first later move that is not forced (a mate line runs to the mate).
 */
export async function buildPuzzle(
  fen: string,
  played: string,
  first: readonly EngineLine[],
  linesAt: LinesAt,
): Promise<PuzzleData | null> {
  const best = first[0];
  if (!best?.moves[0]) return null;
  const bestWin = winPercent(best.score);
  const playedLine = first.find((l) => l.moves[0] === played);
  const mateIn = mateOf(best);
  const mating = mateIn !== null && mateIn <= MAX_MATE;

  const chess = new Chess(fen);
  const side = chess.turn();
  const start = material(chess, side);
  const line: string[] = [];
  const steps: PuzzleMove[][] = [];
  let lines = first;
  let reply: string | undefined;
  for (let step = 0; step < (mating ? mateIn : MAX_STEPS); step++) {
    if (step > 0) {
      if (!reply) break;
      const next = new Chess(chess.fen());
      next.move(parseUci(reply));
      lines = await linesAt(next.fen());
      if (mating ? mateOf(lines[0]) === null : !forced(lines)) break;
      chess.move(parseUci(reply));
      line.push(reply);
    }
    const top = lines[0]!;
    const move = top.moves[0];
    if (!move) break;
    steps.push(movesOf(lines));
    line.push(move);
    chess.move(parseUci(move));
    reply = top.moves[1];
    if (chess.isGameOver()) break;
  }

  // Count material once the opponent has answered, so a capture that is taken back is no gain.
  if (reply && !chess.isGameOver()) chess.move(parseUci(reply));
  const gain = material(chess, side) - start;
  return {
    line,
    steps,
    goal: goalOf(bestWin, gain, mating),
    ...(mating ? { mateIn } : {}),
    lost: bestWin <= LOST_WIN,
    skip: playedLine !== undefined && keepsResult(bestWin, winPercent(playedLine.score)),
  };
}
