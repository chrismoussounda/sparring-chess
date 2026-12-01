import { isError, scoreToCp, type MoveNote } from '@sparring/shared';
import { isIdeaMotif } from '@sparring/tactics';
import { Chess, type Color } from 'chess.js';
import type { MoveReport } from './report.js';

const WON = 80;
const LOST = 20;
const MIN_PAWNS = 1;
const MIN_EVAL_DROP_CP = 150;
/** Below this the engine sees the material coming back or paid for. */
const MIN_MATERIAL_DROP_CP = 50;
/** Past ten pawns the engine's numbers stop meaning much to a player. */
const MAX_EVAL_CP = 1000;
const PLIES = 5;
/** Longer mates are beyond what a player is expected to see. */
const MAX_MISSED_MATE = 3;
const VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function material(chess: Chess, side: Color): number {
  let total = 0;
  for (const row of chess.board()) {
    for (const square of row) {
      if (square) total += (square.color === side ? 1 : -1) * VALUES[square.type]!;
    }
  }
  return total;
}

function materialAfter(fen: string, sans: readonly string[], side: Color): number {
  const chess = new Chess(fen);
  for (const san of sans) chess.move(san);
  return material(chess, side);
}

function materialGap(report: MoveReport, plies: number) {
  const side: Color = report.color === 'white' ? 'w' : 'b';
  const played = [report.played.san, ...report.reply].slice(0, plies);
  const afterPlayed = materialAfter(report.fen, played, side);
  const afterBest = materialAfter(report.fen, report.bestLine.slice(0, plies), side);
  return {
    pawns: afterBest - afterPlayed,
    lost: material(new Chess(report.fen), side) - afterPlayed,
  };
}

function materialNote(report: MoveReport): Omit<MoveNote, 'position'> | null {
  if (scoreToCp(report.scoreBefore) - scoreToCp(report.scoreAfter) < MIN_MATERIAL_DROP_CP) {
    return null;
  }
  const longest = Math.min(report.bestLine.length, report.reply.length + 1);
  const plies = [PLIES, PLIES + 2]
    .map((n) => Math.min(n, longest))
    .map((n) => (n % 2 === 0 ? n - 1 : n))
    .filter((n, i, all) => n >= 1 && all.indexOf(n) === i);
  if (plies.length === 0) return null;
  // A capture the line wins back on the next move pair is not a loss.
  const gaps = plies.map((n) => materialGap(report, n));
  const pawns = Math.min(...gaps.map((g) => g.pawns));
  if (pawns < MIN_PAWNS) return null;

  if (Math.min(...gaps.map((g) => g.lost)) >= MIN_PAWNS) {
    return { cause: 'allowed', motif: report.replyMotifs.find(isIdeaMotif) ?? null, pawns };
  }
  return { cause: 'missed', motif: report.bestMotifs.find(isIdeaMotif) ?? null, pawns };
}

function evalNote(report: MoveReport): Omit<MoveNote, 'position'> | null {
  const { scoreBefore, scoreAfter } = report;
  if (!('cp' in scoreBefore) || !('cp' in scoreAfter)) return null;
  if (Math.abs(scoreBefore.cp) >= MAX_EVAL_CP) return null;
  const drop = scoreBefore.cp - scoreAfter.cp;
  if (drop < MIN_EVAL_DROP_CP) return null;
  return { cause: 'eval', motif: null, pawns: Math.round(drop / 10) / 10 };
}

function mateNote(report: MoveReport, position: MoveNote['position']): MoveNote | null {
  const { scoreBefore, scoreAfter } = report;
  if (!('mate' in scoreBefore) || scoreBefore.mate <= 0 || scoreBefore.mate > MAX_MISSED_MATE) {
    return null;
  }
  if ('mate' in scoreAfter && scoreAfter.mate > 0) return null;
  return { position, cause: 'mate', motif: null, pawns: 0 };
}

/**
 * Win percentage barely moves once a game is decided, so a move that gives up material or a lot
 * of eval goes unmarked there. It is still a habit that would cost an even game.
 */
export function noteOf(report: MoveReport): MoveNote | null {
  const { classification, best, played } = report;
  if (isError(classification.class) || !best || best.uci === played.uci) return null;
  const position =
    classification.winBefore >= WON ? 'won' : classification.winBefore <= LOST ? 'lost' : null;
  if (!position) return null;
  if ('mate' in report.scoreBefore) return mateNote(report, position);
  const note = materialNote(report) ?? evalNote(report);
  return note && { position, ...note };
}
