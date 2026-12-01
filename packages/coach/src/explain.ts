import type { MoveExplanation } from '@sparring/shared';
import { isIdeaMotif } from '@sparring/tactics';
import { Chess, type Color } from 'chess.js';
import { capturesOf, lostPiece, material, materialAfter } from './material.js';
import type { MoveReport } from './report.js';

const MIN_PAWNS = 1;
/** Odd lengths end on the mover's move, so a recapture is counted. */
const SETTLED_PLIES = [5, 7];
const IDEA_PLIES = 5;
const BEST_PLIES = 3;
/** Shown even when the material settles sooner, so the reader sees why it cannot be won back. */
const MIN_PLIES = 3;

/**
 * The mover's material after each odd prefix of `line` (and the whole line when it ends early),
 * then the shortest prefix after which it stays at the settled value: the smallest over
 * `SETTLED_PLIES`, so a capture won back soon after does not count.
 */
function settled(line: readonly string[], value: (plies: number) => number) {
  const lengths: number[] = [];
  for (let n = 1; n < line.length; n += 2) lengths.push(n);
  if (line.length > 0) lengths.push(line.length);
  if (lengths.length === 0) return null;
  const values = new Map(lengths.map((n) => [n, value(n)]));
  const at = (n: number) => values.get(lengths.find((m) => m >= n) ?? line.length)!;
  const final = Math.min(...SETTLED_PLIES.map(at));
  if (final < MIN_PAWNS) return null;
  let plies = line.length;
  for (const n of [...lengths].reverse()) {
    if (values.get(n)! < final) break;
    plies = n;
  }
  return { pawns: final, plies };
}

function mateExplanation(report: MoveReport): MoveExplanation | null {
  const { scoreBefore: before, scoreAfter: after } = report;
  if ('mate' in before && before.mate > 0 && !('mate' in after && after.mate > 0)) {
    const line = report.bestLine.slice(0, before.mate * 2 - 1);
    return { kind: 'mateMissed', line, motif: null, pawns: before.mate, piece: null };
  }
  if ('mate' in after && after.mate < 0 && !('mate' in before && before.mate < 0)) {
    const line = report.reply.slice(0, -after.mate * 2 - 1);
    return { kind: 'mateAllowed', line, motif: null, pawns: -after.mate, piece: null };
  }
  return null;
}

/** Mover's material change along the played line and along the best line, after `plies`. */
function changes(report: MoveReport, side: Color) {
  const played = [report.played.san, ...report.reply];
  const start = material(new Chess(report.fen), side);
  return {
    played,
    lost: (n: number) => start - materialAfter(report.fen, played.slice(0, n), side),
    gained: (n: number) => materialAfter(report.fen, report.bestLine.slice(0, n), side) - start,
  };
}

function losesExplanation(report: MoveReport, side: Color): MoveExplanation | null {
  const { played, lost, gained } = changes(report, side);
  const loss = settled(played, (n) => Math.min(lost(n), lost(n) + gained(n)));
  if (!loss || loss.plies < 2) return null;
  const settledReplies = loss.plies % 2 === 1 ? loss.plies - 2 : loss.plies - 1;
  const replies = Math.max(settledReplies, MIN_PLIES);
  return {
    kind: 'loses',
    line: report.reply.slice(0, replies),
    motif: report.replyMotifs.find(isIdeaMotif) ?? null,
    pawns: loss.pawns,
    piece: lostPiece(capturesOf(report.fen, played.slice(0, settledReplies + 1)), side),
  };
}

function missesExplanation(report: MoveReport, side: Color): MoveExplanation | null {
  const { lost, gained } = changes(report, side);
  const line = report.bestLine;
  const gain = settled(line, (n) => Math.min(gained(n), gained(n) + lost(n)));
  if (!gain) return null;
  const opponent: Color = side === 'w' ? 'b' : 'w';
  return {
    kind: 'misses',
    line: line.slice(0, Math.max(gain.plies, MIN_PLIES)),
    motif: report.bestMotifs.find(isIdeaMotif) ?? null,
    pawns: gain.pawns,
    piece: lostPiece(capturesOf(report.fen, line.slice(0, gain.plies)), opponent),
  };
}

/** Without material changing hands, a hanging piece in the line is only one side of a trade. */
const isMoveIdea = (motif: string) => isIdeaMotif(motif) && motif !== 'hangingPiece';

/** Why a move is worse than the engine's best, from what the lines show. */
export function explainMove(report: MoveReport): MoveExplanation | null {
  if (!report.best || report.best.uci === report.played.uci) return null;
  const side: Color = report.color === 'white' ? 'w' : 'b';
  const mate = mateExplanation(report);
  if (mate) return mate;
  const byMaterial = losesExplanation(report, side) ?? missesExplanation(report, side);
  if (byMaterial) return byMaterial;

  const allowed = report.replyMotifs.find(isMoveIdea);
  if (allowed) {
    const line = report.reply.slice(0, IDEA_PLIES);
    return { kind: 'allows', line, motif: allowed, pawns: 0, piece: null };
  }
  const missed = report.bestMotifs.find(isMoveIdea);
  if (missed) {
    const line = report.bestLine.slice(0, IDEA_PLIES);
    return { kind: 'missesIdea', line, motif: missed, pawns: 0, piece: null };
  }
  const line = report.bestLine.slice(0, BEST_PLIES);
  return { kind: 'eval', line, motif: null, pawns: 0, piece: null };
}
