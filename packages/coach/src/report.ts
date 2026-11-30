import {
  classifyMove,
  negateScore,
  type Classification,
  type Score,
  type Side,
} from '@sparring/shared';
import {
  cook,
  motifChecks,
  moveFacts,
  playerLine,
  positionFacts,
  type MoveFacts,
  type Motif,
  type PositionFacts,
} from '@sparring/tactics';
import { Chess } from 'chess.js';
import { lineToSan } from './san.js';

export interface EngineLine {
  /** UCI moves, starting with the move this line is about. */
  moves: readonly string[];
  /** Score from the side to move's point of view. */
  score: Score;
}

export interface MoveContext {
  /** Position before the move. */
  fen: string;
  played: string;
  /** Engine lines for `fen`, best first. */
  linesBefore: readonly EngineLine[];
  /** Engine lines after the move (the other side to move), best first. */
  linesAfter: readonly EngineLine[];
  /** How likely a player of this level is to find the move (Maia), when known. */
  humanProbability?: number;
}

const MAX_LINE_PLIES = 8;
/** Motif lines end on the mover's move, as Lichess puzzles do. */
const MAX_MOTIF_PLIES = 7;

export interface Alternative {
  san: string;
  line: string[];
  score: Score;
}

export interface MoveReport {
  fen: string;
  fenAfter: string;
  color: Side;
  played: MoveFacts;
  /** Best engine move, or null when the engine had no line. */
  best: MoveFacts | null;
  bestLine: string[];
  /** The opponent's best answer to the played move and how it goes on. */
  reply: string[];
  alternatives: Alternative[];
  /** Mover's point of view. */
  scoreBefore: Score;
  scoreAfter: Score;
  classification: Classification;
  /** Motifs in the best line, for the mover. */
  bestMotifs: Motif[];
  /** Motifs in the reply line, for the opponent. */
  replyMotifs: Motif[];
  position: PositionFacts;
  positionAfter: PositionFacts;
  sacrifice: boolean;
}

function motifLine(fen: string, moves: readonly string[]): Motif[] {
  const plies = Math.min(moves.length, MAX_MOTIF_PLIES);
  const odd = plies % 2 === 1 ? plies : plies - 1;
  if (odd < 1) return [];
  try {
    return cook(playerLine(fen, moves.slice(0, odd)));
  } catch {
    return [];
  }
}

/** The engine has nothing to analyse once a move ends the game. */
function finalLine(chess: Chess): EngineLine | undefined {
  if (chess.isCheckmate()) return { moves: [], score: { mate: -1 } };
  if (chess.isStalemate() || chess.isInsufficientMaterial()) return { moves: [], score: { cp: 0 } };
  return undefined;
}

export function buildMoveReport(context: MoveContext): MoveReport | null {
  const { fen, played } = context;
  const playedFacts = moveFacts(fen, played);
  const top = context.linesBefore[0];
  if (!playedFacts || !top) return null;

  const chess = new Chess(fen);
  chess.move({ from: played.slice(0, 2), to: played.slice(2, 4), promotion: played[4] });
  const fenAfter = chess.fen();
  const answer = context.linesAfter[0] ?? finalLine(chess);
  if (!answer) return null;
  const color: Side = chess.turn() === 'w' ? 'black' : 'white';
  const bestUci = top.moves[0] ?? null;
  const scoreBefore = top.score;
  const scoreAfter = negateScore(answer.score);
  const sacrifice = !!motifChecks.sacrifice!(
    playerLine(fen, [played, ...answer.moves.slice(0, 4)]),
  );

  return {
    fen,
    fenAfter,
    color,
    played: playedFacts,
    best: bestUci ? moveFacts(fen, bestUci) : null,
    bestLine: lineToSan(fen, top.moves.slice(0, MAX_LINE_PLIES)),
    reply: lineToSan(fenAfter, answer.moves.slice(0, MAX_LINE_PLIES)),
    alternatives: context.linesBefore.slice(1).flatMap((line) => {
      const sans = lineToSan(fen, line.moves.slice(0, MAX_LINE_PLIES));
      return sans[0] ? [{ san: sans[0], line: sans, score: line.score }] : [];
    }),
    scoreBefore,
    scoreAfter,
    classification: classifyMove({
      before: scoreBefore,
      after: scoreAfter,
      played,
      best: bestUci,
      topMoves: context.linesBefore.map((l) => l.moves[0] ?? ''),
      sacrifice,
      ...(context.humanProbability !== undefined && {
        humanProbability: context.humanProbability,
      }),
    }),
    bestMotifs: motifLine(fen, top.moves),
    replyMotifs: motifLine(fenAfter, answer.moves),
    position: positionFacts(fen),
    positionAfter: positionFacts(fenAfter),
    sacrifice,
  };
}

/** Every SAN move the coach may write about this move. */
export function allowedMoves(report: MoveReport): string[] {
  return [
    report.played.san,
    ...report.bestLine,
    ...report.reply,
    ...report.alternatives.flatMap((a) => a.line),
  ];
}
